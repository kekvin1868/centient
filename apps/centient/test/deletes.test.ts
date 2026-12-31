// Deleting an account: when it is refused, and what migration 0036 cleans up after accounts deleted before it.
import { describe, expect, it } from 'vitest';
import { migrationsSql, testD1 } from './d1shim';
import { world } from './world';

const NOW = Date.parse('2026-11-13T03:00:00Z');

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
