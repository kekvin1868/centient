// Projects (migration 0029): the terms of each project, its rounds and money asked back. SQL only; the rules live
// in modules/projects/service.ts and domain/rounds.ts.
import { accountInserts } from './accounts';
import { all, uid } from './sql';

export type ProjectRow = {
  account_id: string;
  name: string;
  currency_code: string;
  rate_bp: number;
  round_days: number;
  mode: 'RECURRING' | 'FIXED';
  pays_into_id: string;
  /** Where its first money came from; null = already running when it was added. */
  from_id: string | null;
  started_on: string;
  closed_on: string | null;
};
export type RoundRow = {
  id: string;
  project_id: string;
  starts_on: string;
  principal: number;
  expected: number;
  paid_on: string | null;
  share: number | null;
  entry_ids: string | null;
  history: number;
};
/** A payout as the money that landed in one account: a project's share and any money back, together. */
export type PayoutRow = {
  round_id: string;
  project: string;
  account_id: string;
  amount: number;
  day: string;
  /** Where the Inbox card that has it came from (`inbox_items.source`); null = marked PAID by hand, no card yet. */
  card_source: string | null;
};
export type WithdrawalRow = {
  id: string;
  round_id: string;
  amount: number;
  requested_on: string;
};
export type NewRound = {
  starts_on: string;
  principal: number;
  expected: number;
  paid_on?: string | null;
  share?: number | null;
  history?: boolean;
};

export function projectsRepo(db: D1Database) {
  const s = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v);

  const roundInsert = (ws: string, projectId: string, r: NewRound) =>
    s(
      `INSERT INTO project_rounds (id, workspace_id, project_id, starts_on, principal, expected, paid_on, share, history)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      uid(),
      ws,
      projectId,
      r.starts_on,
      r.principal,
      r.expected,
      r.paid_on ?? null,
      r.share ?? null,
      r.history ? 1 : 0,
    );

  return {
    /** Every project of live accounts, oldest first, with all their rounds and open asks. */
    async list(ws: string) {
      const [projects, rounds, withdrawals] = await db.batch<unknown>([
        s(
          `SELECT p.account_id, a.name, a.currency_code, p.rate_bp, p.round_days, p.mode, p.pays_into_id,
                  p.from_id, p.started_on, p.closed_on
           FROM projects p JOIN accounts a ON a.id = p.account_id
           WHERE p.workspace_id = ? AND a.deleted_at IS NULL ORDER BY a.rowid`,
          ws,
        ),
        s(
          'SELECT id, project_id, starts_on, principal, expected, paid_on, share, entry_ids, history FROM project_rounds WHERE workspace_id = ? ORDER BY starts_on, rowid',
          ws,
        ),
        s(
          'SELECT id, round_id, amount, requested_on FROM project_withdrawals WHERE workspace_id = ?',
          ws,
        ),
      ]);
      return {
        projects: projects.results as ProjectRow[],
        rounds: rounds.results as RoundRow[],
        withdrawals: withdrawals.results as WithdrawalRow[],
      };
    },

    /** Deleted projects by name ("Project 1 (deleted)"): their entries stay, so an export can still say whose. */
    deleted(ws: string) {
      return all<{ id: string; name: string; currency_code: string }>(
        db,
        `SELECT a.id, replace(a.name, ' ' || a.id || ')', ')') AS name, a.currency_code
         FROM projects p JOIN accounts a ON a.id = p.account_id
         WHERE p.workspace_id = ? AND a.deleted_at IS NOT NULL`,
        ws,
      );
    },

    /** What deleted projects paid, per currency: every share, and those paid in `month` (YYYY-MM). */
    earnedByDeleted(ws: string, month: string) {
      return all<{ currency: string; earned: number; earnedMonth: number }>(
        db,
        `SELECT a.currency_code AS currency, SUM(r.share) AS earned,
                SUM(CASE WHEN substr(r.paid_on, 1, 7) = ? THEN r.share ELSE 0 END) AS earnedMonth
         FROM project_rounds r JOIN accounts a ON a.id = r.project_id
         WHERE r.workspace_id = ? AND a.deleted_at IS NOT NULL
         GROUP BY a.currency_code HAVING SUM(r.share) > 0`,
        month,
        ws,
      );
    },

    /**
     * Payouts paid between two days: what each brought into an account of yours (its top up went the other way and is
     * left out). What money coming in is compared with to spot a double.
     */
    payouts(ws: string, from: string, to: string) {
      return all<PayoutRow>(
        db,
        `SELECT r.id AS round_id, replace(a.name, ' (deleted ' || a.id || ')', '') AS project, e.account_id,
                SUM(e.amount) AS amount, r.paid_on AS day, i.source AS card_source
         FROM project_rounds r JOIN accounts a ON a.id = r.project_id JOIN json_each(r.entry_ids) j
           JOIN transactions t ON t.group_id = j.value JOIN entries e ON e.transaction_id = t.id
           LEFT JOIN inbox_items i ON i.id = r.inbox_id
         WHERE r.workspace_id = ? AND r.paid_on BETWEEN ? AND ?
           AND t.deleted_at IS NULL AND e.amount > 0 AND e.account_id <> r.project_id
         GROUP BY r.id, e.account_id ORDER BY r.paid_on, a.rowid`,
        ws,
        from,
        to,
      );
    },

    /** Marks these payouts as the money one Inbox card brought in. */
    claimStatement(ws: string, roundIds: string[], inboxId: string) {
      return s(
        `UPDATE project_rounds SET inbox_id = ?
         WHERE workspace_id = ? AND id IN (SELECT value FROM json_each(?))`,
        inboxId,
        ws,
        JSON.stringify(roundIds),
      );
    },

    /**
     * Which of these entries a project made: its first money (the oldest entry on its account, deleted ones counted)
     * and what its payouts logged. Its rounds are built on them, so the log can't change or delete them one by one.
     * A transfer logged by hand is not one of them, until the project is deleted (DELETED): then every row stays,
     * because what was inside has already gone back.
     */
    async entryOwners(ws: string, ids: string[]) {
      if (!ids.length) return new Map<string, 'LIVE' | 'DELETED'>();
      const list = JSON.stringify(ids);
      const rows = await all<{ id: string; gone: number }>(
        db,
        `SELECT t.group_id AS id, a.deleted_at IS NOT NULL AS gone
         FROM transactions t JOIN entries e ON e.transaction_id = t.id
           JOIN projects p ON p.account_id = e.account_id JOIN accounts a ON a.id = p.account_id
         WHERE t.workspace_id = ? AND t.group_id IN (SELECT value FROM json_each(?))
           AND (a.deleted_at IS NOT NULL OR t.group_id = (
             SELECT g.id FROM entry_groups g JOIN transactions t1 ON t1.group_id = g.id
               JOIN entries e1 ON e1.transaction_id = t1.id
             WHERE e1.account_id = p.account_id ORDER BY g.rowid LIMIT 1))
         UNION
         SELECT j.value, a.deleted_at IS NOT NULL
         FROM project_rounds r JOIN json_each(r.entry_ids) j JOIN accounts a ON a.id = r.project_id
         WHERE r.workspace_id = ? AND j.value IN (SELECT value FROM json_each(?))`,
        ws,
        list,
        ws,
        list,
      );
      return new Map(rows.map(r => [r.id, r.gone ? ('DELETED' as const) : ('LIVE' as const)]));
    },

    /** The entry of a project's starting balance (already running when it was added); null = it has none. */
    async openingEntry(ws: string, projectId: string) {
      const rows = await all<{ id: string }>(
        db,
        `SELECT g.id FROM entry_groups g JOIN transactions t ON t.group_id = g.id JOIN entries e ON e.transaction_id = t.id
         WHERE g.workspace_id = ? AND g.kind = 'OPENING' AND g.deleted_at IS NULL AND e.account_id = ?`,
        ws,
        projectId,
      );
      return rows[0]?.id ?? null;
    },

    /**
     * The projects, closed ones included, that an account is part of: it pays into it, its first money came from it, or
     * a payout landed there. A closed one counts, because taking its last payout back opens it again.
     */
    async using(ws: string, accountId: string) {
      const rows = await all<{ name: string }>(
        db,
        `SELECT a.name FROM projects p JOIN accounts a ON a.id = p.account_id
         WHERE p.workspace_id = ?1 AND a.deleted_at IS NULL AND (p.pays_into_id = ?2 OR p.from_id = ?2 OR EXISTS (
           SELECT 1 FROM project_rounds r JOIN json_each(r.entry_ids) j JOIN transactions t ON t.group_id = j.value
             JOIN entries e ON e.transaction_id = t.id
           WHERE r.project_id = p.account_id AND t.deleted_at IS NULL AND e.account_id = ?2))
         ORDER BY a.rowid`,
        ws,
        accountId,
      );
      return rows.map(r => r.name);
    },

    /** Whether this account is already a project (a repeat of a create). */
    async has(ws: string, accountId: string) {
      const rows = await all<{ n: number }>(
        db,
        'SELECT 1 AS n FROM projects WHERE workspace_id = ? AND account_id = ?',
        ws,
        accountId,
      );
      return rows.length > 0;
    },

    /** The project's account (kind IOU + this row = PROJECT, with its Main pocket), its row and first round. */
    createStatements(
      ws: string,
      p: Omit<ProjectRow, 'name' | 'currency_code' | 'closed_on'>,
      first: NewRound,
      account: { name: string; currency_code: string },
    ) {
      return [
        ...accountInserts(db, ws, p.account_id, {
          ...account,
          kind: 'IOU',
          provider: null,
          due_day: null,
        }),
        s(
          `INSERT INTO projects (account_id, workspace_id, rate_bp, round_days, mode, pays_into_id, from_id, started_on)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          p.account_id,
          ws,
          p.rate_bp,
          p.round_days,
          p.mode,
          p.pays_into_id,
          p.from_id,
          p.started_on,
        ),
        roundInsert(ws, p.account_id, first),
      ];
    },

    /**
     * Takes a project off every list. Unlike an account's delete its entries stay: the shares are real income and the
     * money that went in and out is real too. The name gets its id behind it (names are unique), so a new project can
     * use it again.
     */
    removeStatement(ws: string, projectId: string, now: string) {
      return s(
        `UPDATE accounts SET deleted_at = ?, name = name || ' (deleted ' || id || ')'
         WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL`,
        now,
        projectId,
        ws,
      );
    },

    /** Ends a round with its payout; then either the next round starts or the project closes. */
    paidStatements(
      ws: string,
      round: RoundRow,
      paid: { on: string; share: number; entryIds: string[]; inboxId?: string },
      next: NewRound | null,
    ) {
      return [
        s(
          'UPDATE project_rounds SET paid_on = ?, share = ?, entry_ids = ?, inbox_id = ? WHERE id = ? AND workspace_id = ?',
          paid.on,
          paid.share,
          JSON.stringify(paid.entryIds),
          paid.inboxId ?? null,
          round.id,
          ws,
        ),
        next
          ? roundInsert(ws, round.project_id, next)
          : s(
              'UPDATE projects SET closed_on = ? WHERE account_id = ? AND workspace_id = ?',
              paid.on,
              round.project_id,
              ws,
            ),
      ];
    },

    /** Takes a payout back: the round it opened goes, the paid round is open again, the project reopens. */
    unpaidStatements(ws: string, paid: RoundRow, opened: RoundRow | null) {
      return [
        ...(opened
          ? [s('DELETE FROM project_rounds WHERE id = ? AND workspace_id = ?', opened.id, ws)]
          : []),
        s(
          'UPDATE project_rounds SET paid_on = NULL, share = NULL, entry_ids = NULL, inbox_id = NULL WHERE id = ? AND workspace_id = ?',
          paid.id,
          ws,
        ),
        s(
          'UPDATE projects SET closed_on = NULL WHERE account_id = ? AND workspace_id = ?',
          paid.project_id,
          ws,
        ),
      ];
    },

    /** A past round typed in for the record (no entry). */
    historyStatement(ws: string, projectId: string, r: NewRound) {
      return roundInsert(ws, projectId, { ...r, history: true });
    },

    deleteRound(ws: string, roundId: string) {
      return s(
        'DELETE FROM project_rounds WHERE id = ? AND workspace_id = ? AND history = 1',
        roundId,
        ws,
      ).run();
    },

    /** Changes the terms; null fields stay. */
    update(
      ws: string,
      projectId: string,
      t: { rate_bp?: number; round_days?: number; mode?: string; pays_into_id?: string },
    ) {
      return s(
        `UPDATE projects SET rate_bp = COALESCE(?, rate_bp), round_days = COALESCE(?, round_days),
           mode = COALESCE(?, mode), pays_into_id = COALESCE(?, pays_into_id)
         WHERE account_id = ? AND workspace_id = ?`,
        t.rate_bp ?? null,
        t.round_days ?? null,
        t.mode ?? null,
        t.pays_into_id ?? null,
        projectId,
        ws,
      ).run();
    },

    /** The open round's money and expected share follow new terms or a changed amount. */
    setRound(ws: string, roundId: string, principal: number, expected: number) {
      return s(
        'UPDATE project_rounds SET principal = ?, expected = ? WHERE id = ? AND workspace_id = ?',
        principal,
        expected,
        roundId,
        ws,
      ).run();
    },

    /** Asks money back this round (again = replaced). */
    withdraw(ws: string, roundId: string, amount: number, on: string) {
      return s(
        `INSERT INTO project_withdrawals (id, workspace_id, round_id, amount, requested_on) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (round_id) DO UPDATE SET amount = excluded.amount, requested_on = excluded.requested_on`,
        uid(),
        ws,
        roundId,
        amount,
        on,
      ).run();
    },

    cancelWithdraw(ws: string, roundId: string) {
      return s(
        'DELETE FROM project_withdrawals WHERE round_id = ? AND workspace_id = ?',
        roundId,
        ws,
      ).run();
    },
  };
}
