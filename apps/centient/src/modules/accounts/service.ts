// Account use cases: open, reconcile with the bank, change, delete.
import type { ServiceDeps } from '../../context';
import type { Patch } from '../../lib/schemas';
import { jakartaToday, toOccurredAt } from '../../domain/cycle';
import { cardSetUp, hasBills, isCard, statementOf } from '../../domain/recurring';
import {
  assertBalanced,
  DomainError,
  expense,
  income,
  OPENING_CATEGORY,
  type NewTransaction,
} from '../../domain/ledger';
import type { Account } from '../../repos/accounts';

export type AccountsService = ReturnType<typeof createAccountsService>;

const AND = new Intl.ListFormat('en-GB');
const cardSetupError = () =>
  new DomainError('CARD_SETUP', 'A card or pay later needs its limit, closing day and pay-by day');

export function createAccountsService({ ws, now, repos, catalog }: ServiceDeps) {
  const stamp = () => new Date(now()).toISOString();

  /**
   * An opening balance as INCOME in "Opening balance" (negative for what a card owes). For a card, `billed` is the
   * part still unpaid on its last bill: it is dated on the last closing day so it sits on that bill; the rest
   * (spent since) is dated today and goes on the next one.
   */
  const openingTxs = async (account: Account, amount: number, billed = 0) => {
    const c = await catalog.load();
    const cat = c.opening();
    if (!Number.isSafeInteger(billed) || billed < 0 || (billed > 0 && -amount < billed))
      throw new DomainError('BILLED_TOO_MUCH', 'The last bill can be at most what is used');
    if (billed > 0 && !hasBills(account))
      throw new DomainError('NOT_A_CARD', 'Only a card or pay later has a bill');
    const today = jakartaToday(now());
    const parts: [string, number][] = [];
    if (billed > 0)
      parts.push([statementOf(account.statement_day!, account.due_day, today).cutOff, -billed]);
    if (amount + billed !== 0) parts.push([today, amount + billed]);
    return parts.map(([day, part]) =>
      income({
        occurredAt: toOccurredAt(day, now()),
        account: { id: account.id, currency: account.currency_code },
        envelope: c.defaultEnvelope(account),
        categoryId: cat.id,
        amount: part,
        signed: true,
        note: OPENING_CATEGORY,
      }),
    );
  };

  /**
   * A friend's tab stays a tab. A card's balance is what is used of its limit and a bank's is money in it, so an
   * account with entries or extra pockets can't switch between the two.
   */
  async function assertKindCanChange(row: Account, kind: string) {
    if ((row.kind === 'PROJECT') !== (kind === 'PROJECT'))
      throw new DomainError('KIND_LOCKED', 'A project keeps its type');
    if ((row.kind === 'IOU') !== (kind === 'IOU'))
      throw new DomainError('KIND_LOCKED', '"Friends owe you" accounts keep their type');
    if (isCard(row.kind) === isCard(kind)) return;
    const pockets = (await repos.envelopes.list(ws)).filter(
      e => e.account_id === row.id && e.id !== row.default_envelope_id && !e.archived_at,
    );
    if (pockets.length || (await repos.entries.hasTransactions(ws, row.id)))
      throw new DomainError(
        'CARD_KIND_LOCKED',
        'This account already has entries or pockets. Add a new account instead.',
      );
  }

  return {
    /** Creates an account with its Main pocket; an opening balance (negative for card / pay later debt) goes into Main. */
    async create(i: {
      name: string;
      kind: string;
      provider?: string | null;
      currency?: string;
      dueDay?: number | null;
      statementDay?: number | null;
      creditLimit?: number | null;
      openingBalance?: number;
      /** A card: how much of what is used is still unpaid on its last bill. */
      billedBalance?: number;
    }): Promise<Account> {
      const card = isCard(i.kind);
      // Without these the card has no bill and its limit reads as debt (owner test 2026-11-21).
      if (
        card &&
        !cardSetUp({
          kind: i.kind,
          credit_limit: i.creditLimit ?? null,
          statement_day: i.statementDay ?? null,
          due_day: i.dueDay ?? null,
        })
      )
        throw cardSetupError();
      const account = await repos.accounts.create(ws, {
        name: i.name.trim(),
        kind: i.kind,
        provider: i.provider?.trim().toUpperCase() || null,
        currency_code: i.currency ?? 'IDR',
        due_day: i.dueDay ?? null,
        statement_day: card ? i.statementDay! : null,
        credit_limit: card ? i.creditLimit! : null,
      });
      catalog.invalidate();
      // Opening balance is an INCOME in "Opening balance"; a card's or paylater's debt is negative.
      if (i.openingBalance) {
        const txs = await openingTxs(account, i.openingBalance, i.billedBalance);
        await repos.entries.insert(ws, [{ kind: 'OPENING', command: null, txs }]);
      }
      return account;
    },

    /**
     * Sets an account to the balance the bank shows; the gap goes into or out of its Main pocket. On an account
     * with no entries yet this is its opening balance (first run, a new account). Otherwise the gap becomes
     * spending (or income) in `categoryId` when given, so budgets see it, else an uncategorised
     * "Balance adjustment" that budgets ignore.
     */
    async reconcile(
      accountId: string,
      i: { actual: number; categoryId?: string | null; billed?: number },
    ) {
      if (!Number.isSafeInteger(i.actual)) throw new DomainError('INVALID_AMOUNT');
      const [c, b] = await Promise.all([catalog.load(), repos.entries.balances(ws)]);
      const account = c.account(accountId);
      const at = now();
      const diff = i.actual - (b.accounts[accountId] ?? 0);
      const opening = !(await repos.entries.hasTransactions(ws, accountId));
      const base = {
        occurredAt: toOccurredAt(jakartaToday(at), at),
        account,
        envelope: c.defaultEnvelope(account.row),
      };
      if (diff !== 0 && opening) {
        const txs = await openingTxs(account.row, diff, i.billed);
        for (const tx of txs) assertBalanced(tx, x => c.accountOf(x));
        await repos.entries.insert(ws, [{ kind: 'OPENING', command: null, txs }]);
      } else if (diff !== 0) {
        const correction = { ...base, note: 'Balance correction' };
        let tx: NewTransaction;
        if (i.categoryId) {
          const cat = c.category(i.categoryId, diff < 0 ? 'EXPENSE' : 'INCOME');
          tx =
            diff < 0
              ? expense({ ...correction, categoryId: cat.id, amount: -diff })
              : income({ ...correction, categoryId: cat.id, amount: diff });
        } else {
          tx = income({
            ...correction,
            categoryId: c.adjustment().id,
            amount: diff,
            signed: true,
          });
        }
        assertBalanced(tx, x => c.accountOf(x));
        await repos.entries.insert(ws, [{ kind: 'CORRECTION', command: null, txs: [tx] }]);
      }
      const reconciledAt = new Date(at).toISOString();
      await repos.accounts.update(ws, accountId, { reconciled_at: reconciledAt });
      return { balance: i.actual, reconciled_at: reconciledAt };
    },

    /** PATCH: `archived` becomes a timestamp; a pocket reference must be ours; type and currency have locks. */
    async update(id: string, p: Patch) {
      const { archived, ...rest }: Record<string, unknown> = p;
      if (typeof rest.default_envelope_id === 'string')
        (await catalog.load()).envelope(rest.default_envelope_id);
      if (typeof rest.provider === 'string')
        rest.provider = rest.provider.trim().toUpperCase() || null;
      const row = (await repos.accounts.list(ws)).find(a => a.id === id);
      if (row && typeof rest.kind === 'string') await assertKindCanChange(row, rest.kind);
      // Touching a card's type, limit or days must leave all three set (a rename or hide of an old card still goes).
      const next = { ...row, ...rest } as Account;
      if (
        row &&
        isCard(next.kind) &&
        ['kind', 'credit_limit', 'statement_day', 'due_day'].some(k => k in rest) &&
        !cardSetUp(next)
      )
        throw cardSetupError();
      const currency = typeof rest.currency_code === 'string' ? rest.currency_code : null;
      if (currency && (await repos.entries.hasTransactions(ws, id)))
        throw new DomainError(
          'CURRENCY_LOCKED',
          'This account already has entries. Add a new account for the other currency.',
        );
      if (archived !== undefined) rest.archived_at = archived ? stamp() : null;
      // The account goes first: its update adds a first-use currency row the pockets then point at.
      if (!(await repos.accounts.update(ws, id, rest, stamp())))
        throw new DomainError('NOT_FOUND', 'Not found');
      if (currency) {
        // Its pockets are empty too (no entries), so they simply follow the account's new currency.
        for (const e of (await repos.envelopes.list(ws)).filter(x => x.account_id === id)) {
          await repos.envelopes.update(ws, e.id, { currency_code: currency });
        }
      }
      catalog.invalidate();
    },

    /**
     * Deletes an account with everything that hangs on it (repos/accounts `remove`). Refused while a project or a
     * friend's installments still need it: their rounds and shares live on, and would count money that is gone.
     */
    async remove(id: string): Promise<void> {
      const a = (await catalog.load()).account(id).row;
      if (a.kind === 'PROJECT')
        throw new DomainError('PROJECT_ACCOUNT', 'Delete a project on the Projects tab');
      const [projects, plans] = await Promise.all([
        repos.projects.using(ws, id),
        repos.installments.owedBy(ws, id),
      ]);
      const refuse = (why: string, what: string) => {
        const first = a.archived_at ? 'Delete' : `Hide ${a.name} instead, or delete`;
        throw new DomainError('ACCOUNT_IN_USE', `${why} ${first} ${what} first.`);
      };
      if (projects.length)
        refuse(
          `${AND.format(projects)} ${projects.length > 1 ? 'use' : 'uses'} ${a.name}.`,
          projects.length > 1 ? 'the projects' : 'the project',
        );
      if (plans.length)
        refuse(
          `${a.name} still has installments to pay on ${AND.format(plans)}.`,
          plans.length > 1 ? 'the plans' : 'the plan',
        );
      if (!(await repos.accounts.remove(ws, id, stamp())))
        throw new DomainError('NOT_FOUND', 'Account not found');
      catalog.invalidate();
    },
  };
}
