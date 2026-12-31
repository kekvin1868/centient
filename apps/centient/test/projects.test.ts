// Projects (slice-earnings): round maths, and the service end to end on the owner's examples (2026-11-27).
import { describe, expect, it } from 'vitest';
import { payoutNotes } from '../src/domain/reminders';
import {
  dayOf,
  dueOf,
  expectedOf,
  lateDays,
  nextProjectName,
  nextStart,
  payoutOf,
} from '../src/domain/rounds';
import { migrationsSql, testD1 } from './d1shim';
import { world } from './world';

// 10:00 in Jakarta on the given day.
const at = (day: string) => Date.parse(`${day}T03:00:00Z`);

async function workspace(today: string) {
  const clock = { now: at(today) };
  const w = world({ now: () => clock.now });
  const { workspaceId: ws } = await w.repos.workspaces.ensure('projects@test');
  const svc = () => w.svc(ws);
  const bca = (
    await svc().accounts.create({ name: 'BCA', kind: 'BANK', openingBalance: 20_000_000 })
  ).id;
  const balance = async (id: string) =>
    (await svc().ledger.balances()).accounts.find(a => a.id === id)!.balance;
  const project = async (id: string) => (await svc().projects.list()).items.find(p => p.id === id)!;
  const make = (o: object = {}) =>
    svc().projects.create({
      name: 'Project 1',
      amount: 5_000_000,
      fromAccountId: bca,
      ratePct: 5,
      roundDays: 14,
      mode: 'RECURRING',
      paysIntoId: bca,
      startedOn: '2026-11-10',
      ...o,
    });
  return { w, ws, svc, bca, balance, project, make, clock };
}

describe('round maths', () => {
  it('works out due day, day of round, lateness and the expected share', () => {
    expect(dueOf('2026-11-10', 14)).toBe('2026-11-24');
    expect(dayOf('2026-11-10', 14, '2026-11-13')).toBe(4);
    expect(dayOf('2026-11-10', 14, '2026-12-01')).toBe(14);
    expect(lateDays('2026-11-24', '2026-11-23')).toBe(0);
    expect(lateDays('2026-11-24', '2026-11-26')).toBe(2);
    expect(expectedOf(4_000_000, 375)).toBe(150_000);
  });

  it('starts the next round on the payout day when early, on the due day when on time or late', () => {
    expect(nextStart('2026-11-20', '2026-11-24')).toBe('2026-11-20');
    expect(nextStart('2026-11-24', '2026-11-24')).toBe('2026-11-24');
    expect(nextStart('2026-11-27', '2026-11-24')).toBe('2026-11-24');
  });

  it('pays a withdraw back with the share on the full amount; all of it or a fixed project closes', () => {
    expect(
      payoutOf({
        principal: 5_000_000,
        rateBp: 500,
        mode: 'RECURRING',
        share: 250_000,
        withdraw: 2_500_000,
      }),
    ).toMatchObject({
      closes: false,
      back: 2_500_000,
      total: 2_750_000,
      next: 2_500_000,
      nextExpected: 125_000,
    });
    expect(
      payoutOf({
        principal: 5_000_000,
        rateBp: 500,
        mode: 'RECURRING',
        share: 250_000,
        withdraw: 5_000_000,
      }),
    ).toMatchObject({ closes: true, back: 5_000_000, next: 0 });
    expect(
      payoutOf({ principal: 5_000_000, rateBp: 500, mode: 'FIXED', share: 250_000 }),
    ).toMatchObject({
      closes: true,
      total: 5_250_000,
    });
    expect(
      payoutOf({
        principal: 2_500_000,
        rateBp: 500,
        mode: 'RECURRING',
        share: 125_000,
        topUp: 2_500_000,
      }),
    ).toMatchObject({ next: 5_000_000, nextExpected: 250_000 });
  });
});

describe('the name of a new project', () => {
  it('counts on from the projects there are, and reuses a deleted number instead of running past it', () => {
    expect(nextProjectName([])).toBe('Project 1');
    expect(nextProjectName(['Project 1', 'Kos Depok'])).toBe('Project 3');
    // Three, the last one deleted: Project 3 again. The first one deleted: 3 is taken, so its number comes back.
    expect(nextProjectName(['Project 1', 'Project 2'])).toBe('Project 3');
    expect(nextProjectName(['Project 2', 'Project 3'])).toBe('Project 1');
    // An ordinary account may hold the name too.
    expect(nextProjectName(['Kos'], ['Kos', 'BCA', 'Project 2'])).toBe('Project 1');
  });
});

describe('projects', () => {
  it("runs the owner's withdraw example: 5jt at 5%, ask 2.5jt back on 13 Nov, paid on 24 Nov", async () => {
    const t = await workspace('2026-11-10');
    const id = await t.make();
    expect(await t.balance(t.bca)).toBe(15_000_000);
    expect(await t.balance(id)).toBe(5_000_000);

    t.clock.now = at('2026-11-13');
    await t.svc().projects.withdraw(id, { amount: 2_500_000 });
    let p = await t.project(id);
    expect(p.current).toMatchObject({ day: 4, dueOn: '2026-11-24', expected: 250_000 });
    expect(p.current!.withdrawal).toEqual({ amount: 2_500_000, requestedOn: '2026-11-13' });

    t.clock.now = at('2026-11-24');
    await t.svc().projects.paid(id, { paidOn: '2026-11-24', share: 250_000 });
    expect(await t.balance(t.bca)).toBe(17_750_000);
    expect(await t.balance(id)).toBe(2_500_000);
    p = await t.project(id);
    expect(p.current).toMatchObject({
      startsOn: '2026-11-24',
      dueOn: '2026-12-08',
      principal: 2_500_000,
      expected: 125_000,
      withdrawal: null,
    });
    expect(p.earned).toBe(250_000);
    expect(p.rounds[1]).toMatchObject({ no: 1, share: 250_000, withdrawn: 2_500_000 });
    const returns = (await t.w.repos.categories.list(t.ws)).find(c => c.name === 'Returns')!;
    const income = await t.svc().ledger.listEntries({ categoryId: returns.id, limit: 50 });
    expect(income.items).toHaveLength(1);
  });

  it('starts the next round on the payout day when paid early; late counts days past due', async () => {
    const t = await workspace('2026-11-10');
    const id = await t.make();
    t.clock.now = at('2026-11-20');
    await t.svc().projects.paid(id, { paidOn: '2026-11-20', share: 240_000 });
    expect((await t.project(id)).current).toMatchObject({
      startsOn: '2026-11-20',
      dueOn: '2026-12-04',
    });
    t.clock.now = at('2026-12-07');
    expect((await t.project(id)).current!.lateDays).toBe(3);
  });

  it('keeps the dates when the money comes late: the next round starts on the due day', async () => {
    const t = await workspace('2026-11-27');
    const id = await t.make();
    await t.svc().projects.paid(id, { paidOn: '2026-11-27', share: 250_000 });
    const p = await t.project(id);
    expect(p.rounds[1]).toMatchObject({ paidOn: '2026-11-27', share: 250_000 });
    expect(p.current).toMatchObject({ startsOn: '2026-11-24', dueOn: '2026-12-08' });
    // Taken back and paid early instead: from the payout day, as before.
    await t.svc().projects.unpaid(id);
    await t.svc().projects.paid(id, { paidOn: '2026-11-20', share: 250_000 });
    expect((await t.project(id)).current!.startsOn).toBe('2026-11-20');
  });

  it('tops up inside PAID for the next round', async () => {
    const t = await workspace('2026-11-27');
    const id = await t.make({ amount: 2_500_000, fromAccountId: null, startedOn: '2026-11-13' });
    // Already running: an opening balance, BCA untouched.
    expect(await t.balance(t.bca)).toBe(20_000_000);
    await t.svc().projects.paid(id, {
      paidOn: '2026-11-27',
      share: 125_000,
      topUp: { amount: 2_500_000, fromAccountId: t.bca },
    });
    expect(await t.balance(id)).toBe(5_000_000);
    expect(await t.balance(t.bca)).toBe(20_000_000 + 125_000 - 2_500_000);
    expect((await t.project(id)).current).toMatchObject({
      principal: 5_000_000,
      expected: 250_000,
    });
  });

  it('closes a fixed project with everything back, and takes a payout back', async () => {
    const t = await workspace('2026-11-24');
    const id = await t.make({ mode: 'FIXED' });
    await t.svc().projects.paid(id, { paidOn: '2026-11-24', share: 250_000 });
    let p = await t.project(id);
    expect(p.closedOn).toBe('2026-11-24');
    expect(p.current).toBeNull();
    expect(await t.balance(id)).toBe(0);
    await expect(t.svc().projects.paid(id, { paidOn: '2026-11-24', share: 1 })).rejects.toThrow(
      'closed',
    );

    await t.svc().projects.unpaid(id);
    p = await t.project(id);
    expect(p.closedOn).toBeNull();
    expect(p.current).toMatchObject({ startsOn: '2026-11-10', paidOn: null });
    expect(await t.balance(id)).toBe(5_000_000);
    expect(await t.balance(t.bca)).toBe(15_000_000);
  });

  it('keeps past rounds as history only: totals see them, balances do not', async () => {
    const t = await workspace('2026-11-27');
    const id = await t.make({
      amount: 4_000_000,
      fromAccountId: null,
      startedOn: '2026-11-19',
      ratePct: 4,
    });
    await t
      .svc()
      .projects.addHistory(id, { startsOn: '2026-11-05', paidOn: '2026-11-19', share: 160_000 });
    const p = await t.project(id);
    expect(p.rounds.map(r => [r.no, r.history])).toEqual([
      [2, false],
      [1, true],
    ]);
    expect(p.earned).toBe(160_000);
    // It counts in the month it was paid.
    expect(p.earnedMonth).toBe(160_000);
    expect(await t.balance(t.bca)).toBe(20_000_000);
    await expect(
      t.svc().projects.addHistory(id, { startsOn: '2026-11-20', paidOn: '2026-11-25', share: 1 }),
    ).rejects.toThrow('before the tracked rounds');
    await expect(
      t.svc().projects.addHistory(id, { startsOn: '2026-10-20', paidOn: '2026-10-30', share: 1 }),
    ).rejects.toThrow('14 days long');
  });

  it('is kind PROJECT, never a tab, and refuses what makes no sense', async () => {
    const t = await workspace('2026-11-27');
    const id = await t.make();
    const row = (await t.svc().ledger.balances()).accounts.find(a => a.id === id)!;
    expect(row.kind).toBe('PROJECT');
    await expect(t.svc().projects.withdraw(id, { amount: 6_000_000 })).rejects.toThrow('more than');
    await expect(t.svc().projects.paid(id, { paidOn: '2026-11-01', share: 1 })).rejects.toThrow(
      'before this round',
    );
    await expect(t.make({ name: 'P2', startedOn: '2026-12-01' })).rejects.toThrow('after today');
    await expect(
      t.svc().pockets.create({ accountId: id, name: 'X', kind: 'SPENDING' }),
    ).rejects.toThrow();
    await expect(t.svc().accounts.update(id, { kind: 'BANK' })).rejects.toThrow('keeps its type');
    // The phone's id again = a repeat, nothing new.
    expect(await t.make({ id })).toBe(id);
    expect((await t.svc().projects.list()).items).toHaveLength(1);
    expect((await t.svc().projects.list()).totals).toEqual([
      { currency: 'IDR', out: 5_000_000, earned: 0, earnedMonth: 0 },
    ]);
  });

  it('edits terms: a new % re-prices the open round, a new length moves its due day', async () => {
    const t = await workspace('2026-11-20');
    const id = await t.make();
    await t.svc().projects.update(id, { name: 'Kopi', ratePct: 4.5, roundDays: 7 });
    const p = await t.project(id);
    expect(p).toMatchObject({ name: 'Kopi', ratePct: 4.5, roundDays: 7 });
    expect(p.current).toMatchObject({ expected: 225_000, dueOn: '2026-11-17', lateDays: 3 });
    await t.svc().projects.withdraw(id, { amount: 1_000_000 });
    await expect(t.svc().projects.update(id, { mode: 'FIXED' })).rejects.toThrow(
      'Cancel the withdraw',
    );
  });

  it('deletes one: what it holds goes back where it came from, shares stay, its name is free again', async () => {
    const t = await workspace('2026-11-24');
    const ovo = (await t.svc().accounts.create({ name: 'OVO', kind: 'EWALLET' })).id;
    const id = await t.make();
    expect((await t.project(id)).fromId).toBe(t.bca);
    // Half was withdrawn into another account: only what is still inside goes back.
    await t.svc().projects.withdraw(id, { amount: 2_000_000 });
    await t.svc().projects.paid(id, { paidOn: '2026-11-24', share: 250_000, paysIntoId: ovo });
    await t.svc().projects.remove(id, { toAccountId: t.bca });
    expect(await t.balance(t.bca)).toBe(18_000_000);
    expect(await t.balance(ovo)).toBe(2_250_000);
    expect((await t.svc().projects.list()).items).toEqual([]);
    const { accounts } = await t.svc().ledger.balances();
    expect(accounts.some(a => a.id === id)).toBe(false);
    await expect(t.svc().projects.remove(id, { toAccountId: t.bca })).rejects.toThrow('not found');
    expect((await t.project(await t.make())).name).toBe('Project 1');
  });

  it('deletes one already running: into the account picked, or nowhere when it never came back', async () => {
    const t = await workspace('2026-11-24');
    const a = await t.make({ fromAccountId: null });
    expect((await t.project(a)).fromId).toBeNull();
    await expect(t.svc().projects.remove(a, { toAccountId: a })).rejects.toThrow('must be one of');
    await t.svc().projects.remove(a, { toAccountId: t.bca });
    expect(await t.balance(t.bca)).toBe(25_000_000);
    // The export still names it.
    expect(await t.svc().workspace.csv({})).toContain('Project 1 (deleted),-5000000,IDR');
    const b = await t.make({ fromAccountId: null });
    await t.svc().projects.remove(b, { toAccountId: null });
    expect(await t.balance(t.bca)).toBe(25_000_000);
    expect((await t.svc().projects.list()).totals).toEqual([]);
  });

  const log = async (t: Awaited<ReturnType<typeof workspace>>) =>
    (await t.svc().ledger.listEntries({ limit: 50 })).items;

  it('keeps the rows a project made: they cannot be deleted or changed one by one', async () => {
    const t = await workspace('2026-11-24');
    const id = await t.make();
    await t.svc().projects.paid(id, { paidOn: '2026-11-24', share: 250_000 });
    // Logged by hand, by mistake: not the project's own, so it can still be taken out.
    const [mine] = await t
      .svc()
      .ledger.record([
        { type: 'TRANSFER', fromAccountId: t.bca, toAccountId: id, amount: 1, date: '2026-11-24' },
      ]);
    const rows = (await log(t)).filter(e => e.kind === 'USER');
    expect(rows.map(e => e.project).sort()).toEqual(['LIVE', 'LIVE', undefined]);
    for (const e of rows.filter(x => x.project)) {
      await expect(t.svc().ledger.remove(e.id)).rejects.toThrow('belongs to a project');
      await expect(t.svc().ledger.edit(e.id, e.command!)).rejects.toThrow('belongs to a project');
    }
    await t.svc().ledger.remove(mine);

    // Deleted: the row that gave the money back can't be taken out either, so the money stays back.
    await t.svc().projects.remove(id, { toAccountId: t.bca });
    expect(await t.balance(t.bca)).toBe(20_250_000);
    const after = (await log(t)).filter(e => e.kind === 'USER');
    expect(after.map(e => e.project)).toEqual(['DELETED', 'DELETED', 'DELETED']);
    for (const e of after)
      await expect(t.svc().ledger.remove(e.id)).rejects.toThrow('stays as history');
    expect(await t.balance(t.bca)).toBe(20_250_000);
  });

  it('a starting balance cannot be deleted while it runs, and leaves the log when the money goes nowhere', async () => {
    const t = await workspace('2026-11-24');
    const id = await t.make({ fromAccountId: null });
    const opening = (await log(t)).find(e => e.kind === 'OPENING' && e.project)!;
    await expect(t.svc().ledger.remove(opening.id)).rejects.toThrow('belongs to a project');
    await t.svc().projects.remove(id, { toAccountId: null });
    expect((await log(t)).some(e => e.id === opening.id)).toBe(false);
    expect(await t.balance(t.bca)).toBe(20_000_000);
  });

  it('counts what deleted projects paid, past rounds included, without moving that money again', async () => {
    const t = await workspace('2026-11-24');
    const id = await t.make({ fromAccountId: null });
    const past = { startsOn: '2026-10-13', paidOn: '2026-10-27', share: 160_000 };
    await t.svc().projects.addHistory(id, past);
    await t
      .svc()
      .projects.addHistory(id, { startsOn: '2026-10-27', paidOn: '2026-11-10', share: 240_000 });
    await t.svc().projects.paid(id, { paidOn: '2026-11-24', share: 250_000 });
    expect((await t.project(id)).earned).toBe(650_000);
    const other = await t.make({ name: 'Project 2', fromAccountId: null });
    await t.svc().projects.addHistory(other, past);
    const total = { currency: 'IDR', earned: 810_000, earnedMonth: 490_000 };
    expect((await t.svc().projects.list()).totals).toEqual([{ ...total, out: 10_000_000 }]);

    await t.svc().projects.remove(id, { toAccountId: t.bca });
    // Only the logged share and the money inside reached the balance: past rounds were in the bank before.
    expect(await t.balance(t.bca)).toBe(20_000_000 + 250_000 + 5_000_000);
    expect((await t.svc().projects.list()).totals).toEqual([{ ...total, out: 5_000_000 }]);
    await t.svc().projects.remove(other, { toAccountId: null });
    expect((await t.svc().projects.list()).totals).toEqual([{ ...total, out: 0 }]);
    // Next month they are no longer "this month".
    t.clock.now = at('2026-12-01');
    expect((await t.svc().projects.list()).totals[0].earnedMonth).toBe(0);
  });

  it('ends a running project early with everything back, and can take that back', async () => {
    const t = await workspace('2026-11-20');
    const id = await t.make();
    await t.svc().projects.withdraw(id, { amount: 1_000_000 });
    await t.svc().projects.paid(id, { paidOn: '2026-11-20', share: 200_000, allBack: true });
    expect(await t.project(id)).toMatchObject({
      closedOn: '2026-11-20',
      current: null,
      balance: 0,
    });
    expect(await t.balance(t.bca)).toBe(20_200_000);
    await t.svc().projects.unpaid(id);
    expect(await t.project(id)).toMatchObject({ closedOn: null, balance: 5_000_000 });
    expect(await t.balance(t.bca)).toBe(15_000_000);
  });

  it('migration 0033 finds where older projects got their money', async () => {
    const [before, after] = migrationsSql().split("-- Which account a project's first money");
    const seed = `INSERT INTO workspaces (id, name) VALUES ('w', 'Old');
      INSERT INTO accounts (id, workspace_id, name, kind, currency_code) VALUES
        ('bca', 'w', 'BCA', 'BANK', 'IDR'), ('new', 'w', 'P1', 'IOU', 'IDR'), ('run', 'w', 'P2', 'IOU', 'IDR');
      INSERT INTO projects (account_id, workspace_id, rate_bp, round_days, mode, pays_into_id, started_on) VALUES
        ('new', 'w', 400, 14, 'RECURRING', 'bca', '2026-11-10'), ('run', 'w', 400, 14, 'RECURRING', 'bca', '2026-11-10');
      INSERT INTO transactions (id, workspace_id, type, occurred_at, note) VALUES
        ('t1', 'w', 'TRANSFER', '2026-11-10T03:00:00Z', 'Into P1'), ('t2', 'w', 'TRANSFER', '2026-11-24T03:00:00Z', 'Top up · P2');
      INSERT INTO entries (transaction_id, account_id, amount) VALUES
        ('t1', 'bca', -5), ('t1', 'new', 5), ('t2', 'bca', -1), ('t2', 'run', 1);`;
    const db = testD1(`${before}\n${seed}\n-- Which account a project's first money${after}`);
    const rows = (await db.prepare('SELECT account_id, from_id FROM projects ORDER BY 1').all())
      .results;
    expect(rows).toEqual([
      { account_id: 'new', from_id: 'bca' },
      { account_id: 'run', from_id: null },
    ]);
  });

  it('reminds a payout on its due day only', async () => {
    const t = await workspace('2026-11-10');
    await t.make();
    t.clock.now = at('2026-11-24');
    const { items } = await t.svc().projects.list();
    expect(payoutNotes(items, '2026-11-24')).toEqual([
      expect.objectContaining({ title: 'Project 1 payout due today', body: 'About Rp250.000' }),
    ]);
    expect(payoutNotes(items, '2026-11-25')).toEqual([]);
  });

  it('migration 0029 seeds Returns once in an old workspace', async () => {
    const [before, after] = migrationsSql().split('-- Projects (slice-earnings');
    const seed = `INSERT INTO workspaces (id, name) VALUES ('w', 'Old'), ('v', 'Has it');
      INSERT INTO categories (id, workspace_id, name, kind) VALUES ('r', 'v', 'Returns', 'INCOME');`;
    const db = testD1(`${before}\n${seed}\n-- Projects (slice-earnings${after}`);
    const rows = (
      await db
        .prepare("SELECT workspace_id FROM categories WHERE name = 'Returns' ORDER BY 1")
        .all()
    ).results;
    expect(rows).toEqual([{ workspace_id: 'v' }, { workspace_id: 'w' }]);
  });
});
