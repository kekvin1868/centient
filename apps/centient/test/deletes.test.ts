// A delete is complete: nothing live is left pointing at what was deleted. A deleted account, pocket or category keeps
// its row (flagged), so the database's foreign keys never object to a forgotten link; this test does. It reads the
// links from the schema itself, so a new column that points at one of them fails here until its delete handles it.
import { describe, expect, it } from 'vitest';
import { migrationsSql, testD1 } from './d1shim';
import { filled, NOW } from './filled';
import { world } from './world';

type Link = { child: string; col: string; parent: string };
const name = (l: Link) => `${l.child}.${l.col}`;

/** Links that may keep pointing at a deleted row, each with why nothing shows it. */
const MAY_POINT: Record<string, string> = {
  'entries.transaction_id': 'a line is part of its transaction',
  'allocations.transaction_id': 'a line is part of its transaction',
  'projects.account_id': 'a project is its account: deleted as one',
  'account_name_history.account_id': 'old names, read only next to a live account',
  'card_statements.account_id': "what a card's statement said, read only with a live card",
  'transactions.group_id': 'deleted together with their entry (repos/entries removeStatements)',
  'inbox_items.entry_id': 'only on a card already handled',
  'inbox_items.suggested_entry_id': 'the suggestion is looked up live: gone reads as none',
  'bill_payments.entry_id': 'read through a join that skips deleted entries',
  'installment_payments.entry_id': 'a share whose entry is deleted reads as unpaid',
  'installment_plans.purchase_entry_id':
    'a plan whose purchase is deleted is gone with it (LIVE_PURCHASE)',
  'plan_interest.entry_id': 'read through a join that skips deleted entries',
  'card_interest.entry_id': 'read through a join that skips deleted entries',
  'installment_parties.plan_id': 'read only with a live plan',
  'installment_payments.plan_id': 'read only with a live plan',
  'plan_interest.plan_id': 'read only with a live plan',
  'card_interest.plan_id': 'the interest was charged, whatever became of the plan',
  'budget_limits.budget_id': 'read only with a live budget',
  'budget_alerts.budget_id': 'no code yet',
};

/** Which rows count as live, where that is more than an empty `deleted_at`. */
const LIVE: Record<string, string> = {
  entries: 'c.transaction_id IN (SELECT id FROM transactions WHERE deleted_at IS NULL)',
  allocations: 'c.transaction_id IN (SELECT id FROM transactions WHERE deleted_at IS NULL)',
  installment_parties: 'c.plan_id IN (SELECT id FROM installment_plans WHERE deleted_at IS NULL)',
  projects: 'c.account_id IN (SELECT id FROM accounts WHERE deleted_at IS NULL)',
  inbox_items: "c.status = 'REVIEW'",
  recurring: 'c.archived_at IS NULL',
};

async function schema(db: D1Database) {
  const rows = async <T>(sql: string) => (await db.prepare(sql).all<T>()).results;
  const flagged = (
    await rows<{ name: string }>(
      `SELECT m.name FROM sqlite_master m, pragma_table_info(m.name) c
       WHERE m.type = 'table' AND c.name = 'deleted_at' AND m.name <> 'workspaces'`,
    )
  ).map(t => t.name);
  const links = (
    await rows<Link>(
      `SELECT m.name AS child, f."from" AS col, f."table" AS parent
       FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table'`,
    )
  ).filter(l => flagged.includes(l.parent));
  const live = (l: Link) =>
    LIVE[l.child] ?? (flagged.includes(l.child) ? 'c.deleted_at IS NULL' : '1');
  const count = async (l: Link, where: string) =>
    (
      await rows<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${l.child} c JOIN ${l.parent} p ON p.id = c.${l.col}
       WHERE ${live(l)} AND ${where}`,
      )
    )[0].n;
  return {
    links,
    /** Links with a live row that points at this account, pocket or category, or at a pocket of this account. */
    async pointing(id: string) {
      const out: string[] = [];
      for (const l of links)
        if (
          await count(
            l,
            `(p.id = '${id}'${l.parent === 'envelopes' ? ` OR p.account_id = '${id}'` : ''})`,
          )
        )
          out.push(name(l));
      return out;
    },
    /** Links with a live row that points at something deleted. A deleted project's entries stay as history. */
    async loose() {
      const out: string[] = [];
      for (const l of links) {
        const history =
          l.parent === 'accounts' ? ' AND p.id NOT IN (SELECT account_id FROM projects)' : '';
        if (!MAY_POINT[name(l)] && (await count(l, `p.deleted_at IS NOT NULL${history}`)))
          out.push(name(l));
      }
      return out;
    },
  };
}

describe('a delete is complete', () => {
  it('leaves nothing live pointing at a deleted account, pocket or category', async () => {
    // The proof of payment's file: kept nowhere, no test here reads it.
    const store = { put: async () => {}, get: async () => null, delete: async () => {} };
    const w = world({ now: () => NOW, store });
    const me = await filled(w, 'deletes@test');
    const db = await schema(w.db);
    const { svc } = me;
    const seen = new Set<string>();
    const removes = async (id: string, run: () => Promise<unknown>) => {
      for (const l of await db.pointing(id)) seen.add(l);
      await run();
      expect(await db.loose()).toEqual([]);
    };
    const refuses = async (id: string) => {
      for (const l of await db.pointing(id)) seen.add(l);
      await expect(svc().accounts.remove(id)).rejects.toMatchObject({ code: 'ACCOUNT_IN_USE' });
    };

    // What the shared fixture doesn't have: a bill out of a pocket, a card with a category, a project paid for by BCA.
    const fun = await me.cat('Fun');
    await svc().recurring.create({
      name: 'Gym',
      accountId: me.bca,
      envelopeId: me.pocket,
      categoryId: fun,
      amount: 200_000,
      everyMonths: 1,
      nextDue: '2026-11-25',
    });
    await svc().budgets.set({ categoryId: fun, limit: 300_000 });
    const [waiting] = (await svc().inbox.list()).items;
    await svc().inbox.update(waiting.id, { categoryId: fun });
    const funded = await svc().projects.create({
      name: 'Project 2',
      amount: 500_000,
      fromAccountId: me.bca,
      ratePct: 5,
      roundDays: 14,
      mode: 'RECURRING',
      paysIntoId: me.bca,
      startedOn: '2026-11-10',
    });

    const other = await me.cat('Shopping');
    await removes(fun, () => svc().categories.remove(fun, other));
    // The filled pocket goes with BCA below; an empty one can go by itself.
    const spare = await svc().pockets.create({
      accountId: me.bca,
      name: 'Spare',
      kind: 'SPENDING',
    });
    await svc().budgets.set({ envelopeId: spare.id, limit: 100_000 });
    await svc().pockets.update(spare.id, { archived: true });
    await removes(spare.id, () => svc().pockets.remove(spare.id));

    await refuses(me.bca);
    await svc().projects.remove(me.project, { toAccountId: null });
    await refuses(me.bca);
    await svc().projects.remove(funded, { toAccountId: me.bca });
    await removes(me.bca, () => svc().accounts.remove(me.bca));

    const budi = (await w.repos.accounts.list(me.ws)).find(a => a.name === 'Budi')!.id;
    await refuses(budi);
    await removes(me.card, () => svc().accounts.remove(me.card));
    await removes(budi, () => svc().accounts.remove(budi));

    // Every link was there to be cut. A new one shows up here: make it in the test, or say above why it may stay.
    const never = db.links.map(name).filter(l => !seen.has(l) && !MAY_POINT[l]);
    expect(never).toEqual([]);
    // And no reason outlives its link.
    expect(Object.keys(MAY_POINT).filter(k => !db.links.some(l => name(l) === k))).toEqual([]);
  });
});

describe('what else a deleted account touches', () => {
  async function workspace() {
    const w = world({ now: () => NOW });
    const { workspaceId: ws } = await w.repos.workspaces.ensure('touches@test');
    const svc = () => w.svc(ws);
    const bank = async (name: string, o: object = {}) =>
      (await svc().accounts.create({ name, kind: 'BANK', openingBalance: 5_000_000, ...o })).id;
    const named = async (name: string) =>
      (await w.repos.accounts.list(ws)).find(a => a.name === name)!.id;
    const food = (await w.repos.categories.list(ws)).find(c => c.name === 'Food & Drink')!.id;
    const balance = async (id: string) =>
      (await svc().ledger.balances()).accounts.find(a => a.id === id)!.balance;
    return { w, ws, svc, bank, named, food, balance };
  }

  it('is refused while a project uses it, and says what to do', async () => {
    const t = await workspace();
    const [bca, mandiri] = [await t.bank('BCA'), await t.bank('Mandiri')];
    const make = (name: string, o: object = {}) =>
      t.svc().projects.create({
        name,
        amount: 1_000_000,
        fromAccountId: bca,
        ratePct: 5,
        roundDays: 14,
        mode: 'RECURRING',
        paysIntoId: mandiri,
        startedOn: '2026-10-30',
        ...o,
      });
    const lele = await make('Lele');
    await expect(t.svc().accounts.remove(lele)).rejects.toThrow('Delete a project on the Projects');
    await expect(t.svc().accounts.remove(bca)).rejects.toThrow(
      'Lele uses BCA. Hide BCA instead, or delete the project first.',
    );
    const kopi = await make('Kopi', { fromAccountId: null });
    await expect(t.svc().accounts.remove(mandiri)).rejects.toThrow(
      'Lele and Kopi use Mandiri. Hide Mandiri instead, or delete the projects first.',
    );
    // One payout that landed somewhere else counts, and so does a closed project: Take back opens it again.
    const jago = await t.bank('Jago');
    await t.svc().projects.paid(kopi, {
      paidOn: '2026-11-13',
      share: 50_000,
      paysIntoId: jago,
      allBack: true,
    });
    await expect(t.svc().accounts.remove(jago)).rejects.toThrow('Kopi uses Jago.');
    await t.svc().accounts.update(jago, { archived: true });
    await expect(t.svc().accounts.remove(jago)).rejects.toThrow(
      'Kopi uses Jago. Delete the project first.',
    );
    await t.svc().projects.remove(kopi, { toAccountId: null });
    await t.svc().accounts.remove(jago);
    // Nothing was touched by the refusals.
    expect(await t.balance(lele)).toBe(1_000_000);
    expect(await t.balance(bca)).toBe(4_000_000);
  });

  it("is refused for a friend's tab with installments to pay, until the last one is paid", async () => {
    const t = await workspace();
    const card = await t.bank('Card', {
      kind: 'CREDIT_CARD',
      creditLimit: 20_000_000,
      statementDay: 20,
      dueDay: 5,
      openingBalance: -1_500_000,
    });
    const plan = await t.svc().installments.create({
      accountId: card,
      name: 'Phone',
      amountPerInstallment: 500_000,
      installments: 3,
      paidCount: 1,
      myShare: 250_000,
      others: [{ name: 'Budi', share: 250_000 }],
      alreadyInBalance: true,
    });
    const budi = await t.named('Budi');
    await t.svc().installments.markPaid(plan.id, 2, 1, {});
    await expect(t.svc().accounts.remove(budi)).rejects.toThrow(
      'Budi still has installments to pay on Phone. Hide Budi instead, or delete the plan first.',
    );
    await t.svc().installments.markPaid(plan.id, 3, 1, {});
    await t.svc().accounts.remove(budi);
  });

  it('takes its budgets, and leaves the other half of a top-up as a payment of its own', async () => {
    const t = await workspace();
    const [bca, ovo] = [await t.bank('BCA'), await t.bank('OVO', { kind: 'EWALLET' })];
    const pocket = await t
      .svc()
      .pockets.create({ accountId: bca, name: 'Jajan', kind: 'SPENDING' });
    await t.svc().budgets.set({ envelopeId: pocket.id, limit: 1_000_000 });
    await t.svc().budgets.set({ categoryId: t.food, limit: 1_000_000 });
    await t.svc().inbox.saveApp('myBCA', bca);
    await t.svc().inbox.saveApp('OVO', ovo);
    await t.svc().inbox.banner({ text: 'You spent IDR 10,000.00 at Account Transfer.' });
    await t
      .svc()
      .inbox.banner({ text: 'Top up sebesar Rp10.000 melalui Bank BCA, telah berhasil' });
    expect((await t.svc().inbox.list()).items.map(i => i.pairId !== null)).toEqual([true, true]);
    await t.svc().accounts.remove(bca);
    expect((await t.svc().budgets.status()).budgets.map(b => b.envelopeId)).toEqual([null]);
    const { items, addable } = await t.svc().inbox.list();
    expect(items).toMatchObject([{ app: 'OVO', pairId: null }]);
    expect(addable).toBe(1);
  });

  /** Andi pays back two bills at once: one paid from BCA, one from Mandiri. */
  async function paidBack() {
    const t = await workspace();
    const [bca, mandiri] = [await t.bank('BCA'), await t.bank('Mandiri')];
    const bill = (accountId: string) => ({
      type: 'EXPENSE' as const,
      accountId,
      categoryId: t.food,
      amount: 90_000,
      date: '2026-11-11',
      split: { people: 2, parties: [{ name: 'Andi', share: 45_000 }] },
    });
    const [one] = await t.svc().ledger.record([bill(bca)]);
    const [two] = await t.svc().ledger.record([bill(mandiri)]);
    const andi = await t.named('Andi');
    const bills = [one, two].map(entryId => ({ entryId, amount: 45_000 }));
    const [payback] = await t.svc().ledger.record([
      {
        type: 'TRANSFER',
        fromAccountId: andi,
        toAccountId: mandiri,
        amount: 90_000,
        date: '2026-11-12',
        bills,
      },
    ]);
    const saved = async () => (await t.w.repos.entries.get(t.ws, payback))!;
    return { ...t, bca, mandiri, andi, bills, payback, saved };
  }

  it("cuts a Paid back's link to a bill that went, and the Paid back can still be edited", async () => {
    const t = await paidBack();
    await t.svc().accounts.remove(t.bca);
    const { command, version } = await t.saved();
    expect(command).toMatchObject({ amount: 90_000, bills: [t.bills[1]] });
    expect(version).toBe(2);
    // The money did arrive: Andi has paid for a bill that is gone, so you owe it.
    expect(await t.balance(t.andi)).toBe(-45_000);
    await t.svc().ledger.edit(t.payback, { ...(command as object), note: 'cash' } as never);
    // The last link takes the whole list with it (an empty one is refused).
    const alone = await paidBack();
    await alone.svc().accounts.remove(alone.bca);
    await alone.w.db
      .prepare("UPDATE entry_groups SET deleted_at = 'x' WHERE id = ?")
      .bind(alone.bills[1].entryId)
      .run();
    await alone.w.repos.entries.unlinkBills(alone.ws).run();
    expect(await alone.saved()).toMatchObject({ version: 3 });
    expect((await alone.saved()).command).not.toHaveProperty('bills');
  });

  it('migration 0036 cleans up after accounts deleted before', async () => {
    const [before, after] = migrationsSql().split(
      '-- Deleting an account now takes everything that hangs on it',
    );
    const w = world({ db: testD1(before), now: () => NOW });
    const run = (sql: string) => w.db.prepare(sql).run();
    const get = (sql: string) => w.db.prepare(sql).first();
    for (const sql of [
      "INSERT INTO workspaces (id, name) VALUES ('w', 'W')",
      "INSERT INTO accounts (id, workspace_id, name, kind, deleted_at) VALUES ('gone', 'w', 'G', 'BANK', '2026-11-01'), ('here', 'w', 'H', 'BANK', NULL), ('proj', 'w', 'P', 'IOU', '2026-11-01')",
      "INSERT INTO projects (account_id, workspace_id, rate_bp, round_days, mode, pays_into_id, started_on) VALUES ('proj', 'w', 500, 14, 'FIXED', 'here', '2026-10-01')",
      "INSERT INTO envelopes (id, workspace_id, account_id, name) VALUES ('eg', 'w', 'gone', 'Main'), ('eh', 'w', 'here', 'Main'), ('ep', 'w', 'proj', 'Main')",
      "INSERT INTO budgets (id, workspace_id, envelope_id) VALUES ('bg', 'w', 'eg'), ('bh', 'w', 'eh')",
      "INSERT INTO auto_log_apps (workspace_id, app, account_id) VALUES ('w', 'myBCA', 'gone'), ('w', 'OVO', 'here')",
      "INSERT INTO inbox_items (id, workspace_id, source, status, account_id, pair_id) VALUES ('i1', 'w', 'TEXT', 'DISMISSED', 'gone', 'i2'), ('i2', 'w', 'TEXT', 'REVIEW', 'here', 'i2'), ('i3', 'w', 'TEXT', 'REVIEW', 'here', 'i3')",
      "INSERT INTO entry_groups (id, workspace_id, deleted_at) VALUES ('dead', 'w', '2026-11-01'), ('bill', 'w', NULL)",
      `INSERT INTO entry_groups (id, workspace_id, command) VALUES
        ('both', 'w', '{"type":"TRANSFER","bills":[{"entryId":"dead","amount":1},{"entryId":"bill","amount":2}]}'),
        ('one', 'w', '{"type":"TRANSFER","bills":[{"entryId":"dead","amount":1}]}'),
        ('fine', 'w', '{"type":"TRANSFER","bills":[{"entryId":"bill","amount":2}]}'),
        ('none', 'w', '{"type":"EXPENSE"}')`,
    ])
      await run(sql);
    for (const sql of after.slice(after.indexOf('\n')).split(/;\n/)) if (sql.trim()) await run(sql);
    const list = (sql: string) => get(sql).then(r => Object.values(r as object)[0]);
    expect(await list('SELECT group_concat(id) FROM budgets WHERE deleted_at IS NULL')).toBe('bh');
    expect(await list('SELECT group_concat(id) FROM envelopes WHERE deleted_at IS NULL')).toBe(
      'eh,ep',
    );
    expect(await list('SELECT group_concat(app) FROM auto_log_apps WHERE account_id IS NULL')).toBe(
      'myBCA',
    );
    expect(await list('SELECT group_concat(id) FROM inbox_items WHERE pair_id IS NOT NULL')).toBe(
      'i3',
    );
    const { results } = await w.db
      .prepare('SELECT id, version, command FROM entry_groups WHERE command IS NOT NULL')
      .all<{ id: string; version: number; command: string }>();
    expect(results.map(r => [r.id, r.version, JSON.parse(r.command)])).toEqual([
      ['both', 2, { type: 'TRANSFER', bills: [{ entryId: 'bill', amount: 2 }] }],
      ['one', 2, { type: 'TRANSFER' }],
      ['fine', 1, { type: 'TRANSFER', bills: [{ entryId: 'bill', amount: 2 }] }],
      ['none', 1, { type: 'EXPENSE' }],
    ]);
  });
});
