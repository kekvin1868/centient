// Accounts: where money is held (bank, e-wallet, card, IOU, ...). Each has a Main pocket.
import { currencyRow } from './currencies';
import { unlinkBills } from './entries';
import { all, uid, updateStatement } from './sql';

export type Account = {
  id: string;
  name: string;
  kind: string;
  provider: string | null;
  currency_code: string;
  default_envelope_id: string | null;
  due_day: number | null;
  /** Credit card / pay later: the day of the month its statement closes. */
  statement_day: number | null;
  /** Credit card / pay later: the limit; left to spend = credit_limit + balance (the balance is the debt). */
  credit_limit: number | null;
  reconciled_at: string | null;
  archived_at: string | null;
  /** A tab below 0 you keep for now: the day you plan to return it. */
  kept_until: string | null;
};
export type NewAccount = Omit<
  Account,
  | 'id'
  | 'reconciled_at'
  | 'archived_at'
  | 'default_envelope_id'
  | 'kept_until'
  | 'statement_day'
  | 'credit_limit'
> & { credit_limit?: number | null; statement_day?: number | null };

// "Debit card" is stored as kind BANK + subtype DEBIT_CARD (migration 0007: the accounts table's kind CHECK
// cannot change without a rebuild that D1's always-on foreign keys block). A project (money in someone's project,
// migration 0029) is kind IOU with a `projects` row: subtype's own CHECK allows only DEBIT_CARD. Only this file
// knows that; everything else sees kind DEBIT_CARD / PROJECT.
const KIND_SQL = `CASE WHEN subtype = 'DEBIT_CARD' THEN 'DEBIT_CARD'
  WHEN EXISTS (SELECT 1 FROM projects p WHERE p.account_id = accounts.id) THEN 'PROJECT' ELSE kind END`;
const storedKind = (kind: string) =>
  kind === 'DEBIT_CARD'
    ? { kind: 'BANK', subtype: 'DEBIT_CARD' }
    : { kind: kind === 'PROJECT' ? 'IOU' : kind, subtype: null };

/** Columns a PATCH may touch. Anything else in the request is ignored. */
const PATCHABLE = [
  'name',
  'kind',
  'subtype',
  'provider',
  'currency_code',
  'default_envelope_id',
  'due_day',
  'statement_day',
  'credit_limit',
  'reconciled_at',
  'archived_at',
  'kept_until',
];

/** An account and its Main pocket (its default): currency row if new, account, pocket, then the default link. */
export function accountInserts(
  db: D1Database,
  ws: string,
  id: string,
  a: NewAccount,
): D1PreparedStatement[] {
  const k = storedKind(a.kind);
  const main = `${id}:main`;
  return [
    currencyRow(db, a.currency_code),
    db
      .prepare(
        'INSERT INTO accounts (id, workspace_id, name, kind, subtype, provider, currency_code, due_day, statement_day, credit_limit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        id,
        ws,
        a.name,
        k.kind,
        k.subtype,
        a.provider,
        a.currency_code,
        a.due_day,
        a.statement_day ?? null,
        a.credit_limit ?? null,
      ),
    db
      .prepare(
        "INSERT INTO envelopes (id, workspace_id, account_id, name, currency_code, kind) VALUES (?, ?, ?, 'Main', ?, 'SPENDING')",
      )
      .bind(main, ws, id, a.currency_code),
    db.prepare('UPDATE accounts SET default_envelope_id = ? WHERE id = ?').bind(main, id),
  ];
}

export function accountsRepo(db: D1Database) {
  return {
    list(ws: string) {
      return all<Account>(
        db,
        `SELECT id, name, ${KIND_SQL} AS kind, provider, currency_code, default_envelope_id, due_day, statement_day, credit_limit, reconciled_at, archived_at, kept_until
        FROM accounts WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY name`,
        ws,
      );
    },

    /** Creates the account with its Main pocket (the account's default). */
    async create(ws: string, a: NewAccount): Promise<Account> {
      const id = uid();
      await db.batch(accountInserts(db, ws, id, a));
      return {
        ...a,
        id,
        default_envelope_id: `${id}:main`,
        statement_day: a.statement_day ?? null,
        credit_limit: a.credit_limit ?? null,
        reconciled_at: null,
        archived_at: null,
        kept_until: null,
      };
    },

    /**
     * Patches whitelisted columns; false when the account is not in this workspace. A changed `name` also
     * saves the old one (with `at`) in account_name_history, in the same batch, so both land or neither.
     */
    async update(ws: string, id: string, patch: Record<string, unknown>, at?: string) {
      if (typeof patch.kind === 'string') patch = { ...patch, ...storedKind(patch.kind) };
      if (typeof patch.currency_code === 'string') await currencyRow(db, patch.currency_code).run();
      const stmt = updateStatement(
        db,
        'accounts',
        PATCHABLE,
        ws,
        id,
        patch,
        ' AND deleted_at IS NULL',
      );
      if (!stmt) return true;
      if (typeof patch.name !== 'string' || !at) return (await stmt.run()).meta.changes > 0;
      // The history row reads the name before the UPDATE in the batch changes it.
      const [, r] = await db.batch([
        db
          .prepare(
            `INSERT INTO account_name_history (id, workspace_id, account_id, old_name, changed_at)
            SELECT ?, workspace_id, id, name, ? FROM accounts
            WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL AND name != ?`,
          )
          .bind(uid(), at, id, ws, patch.name),
        stmt,
      ]);
      return r.meta.changes > 0;
    },

    /** Old names per account, newest first: `{ [accountId]: [{ name, at }] }`. */
    async formerNames(ws: string) {
      const out: Record<string, { name: string; at: string }[]> = {};
      for (const r of await all<{ account_id: string; old_name: string; changed_at: string }>(
        db,
        'SELECT account_id, old_name, changed_at FROM account_name_history WHERE workspace_id = ? ORDER BY changed_at DESC, rowid DESC',
        ws,
      ))
        (out[r.account_id] ??= []).push({ name: r.old_name, at: r.changed_at });
      return out;
    },

    /**
     * Soft-deletes the account and everything that hangs on it: every entry that touches it, its pockets with their
     * budgets, its recurring bills and installment plans, and what waits for it in the Inbox. What only names it lets
     * go. False when it is not in this workspace. A new column that points at an account, a pocket or a category must
     * be handled where those are deleted; test/deletes.test.ts fails until it is.
     */
    async remove(ws: string, id: string, now: string) {
      // Whole entries go, so a split bill paid from this account disappears with its IOU half.
      // ponytail: the name gets a suffix because accounts keep UNIQUE (workspace_id, name); a partial
      // index needs a table rebuild, worth it only if deleted names must stay readable in the database.
      const [, , acc] = await db.batch([
        db
          .prepare(
            `UPDATE entry_groups SET deleted_at = ? WHERE workspace_id = ? AND deleted_at IS NULL AND id IN (
          SELECT t.group_id FROM transactions t JOIN entries e ON e.transaction_id = t.id
          WHERE t.workspace_id = ? AND e.account_id = ? AND t.deleted_at IS NULL)`,
          )
          .bind(now, ws, ws, id),
        db
          .prepare(
            `UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE workspace_id = ? AND deleted_at IS NULL
          AND group_id IN (SELECT id FROM entry_groups WHERE workspace_id = ? AND deleted_at = ?)`,
          )
          .bind(now, now, ws, ws, now),
        db
          .prepare(
            `UPDATE accounts SET deleted_at = ?, name = name || ' (deleted ' || ? || ')' WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL`,
          )
          .bind(now, now, id, ws),
        db
          .prepare(
            'UPDATE recurring SET archived_at = ? WHERE workspace_id = ? AND account_id = ? AND archived_at IS NULL',
          )
          .bind(now, ws, id),
        db
          .prepare(
            'UPDATE installment_plans SET deleted_at = ? WHERE workspace_id = ? AND account_id = ? AND deleted_at IS NULL',
          )
          .bind(now, ws, id),
        db
          .prepare(
            "UPDATE inbox_items SET status = 'DISMISSED' WHERE workspace_id = ? AND account_id = ? AND status = 'REVIEW'",
          )
          .bind(ws, id),
        // A top-up's other half is a payment of its own now.
        db
          .prepare(
            `UPDATE inbox_items SET pair_id = NULL WHERE workspace_id = ? AND pair_id IN (
            SELECT pair_id FROM inbox_items WHERE workspace_id = ? AND account_id = ?)`,
          )
          .bind(ws, ws, id),
        db
          .prepare(
            `UPDATE budgets SET deleted_at = ? WHERE workspace_id = ? AND deleted_at IS NULL
            AND envelope_id IN (SELECT id FROM envelopes WHERE account_id = ?)`,
          )
          .bind(now, ws, id),
        db
          .prepare(
            'UPDATE envelopes SET deleted_at = ? WHERE workspace_id = ? AND account_id = ? AND deleted_at IS NULL',
          )
          .bind(now, ws, id),
        db
          .prepare(
            'UPDATE auto_log_apps SET account_id = NULL WHERE workspace_id = ? AND account_id = ?',
          )
          .bind(ws, id),
        unlinkBills(db, ws),
      ]);
      return acc.meta.changes > 0;
    },
  };
}
