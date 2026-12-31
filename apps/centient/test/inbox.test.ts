// The Inbox: the duplicate rule, a CSV import, reviewing (add, link, dismiss, add all) and undoing an import;
// services and D1 repos against SQLite with the real migrations.
import { describe, expect, it } from 'vitest';
import { payoutTwins, suggestDuplicates } from '../src/domain/inbox';
import { world } from './world';

const at = (day: string) => Date.parse(`${day}T03:00:00Z`);

async function workspace() {
  const w = world({ now: () => at('2026-11-12') });
  const { workspaceId: ws } = await w.repos.workspaces.ensure('inbox@test');
  const svc = () => w.svc(ws);
  const cat = (name: string) =>
    w.repos.categories.list(ws).then(cs => cs.find(c => c.name === name)!.id);
  const bca = (
    await svc().accounts.create({ name: 'BCA', kind: 'BANK', openingBalance: 5_000_000 })
  ).id;
  const food = await cat('Food & Drink');
  const row = (date: string, amount: number, merchant?: string, o: object = {}) => ({
    date,
    amount,
    merchant,
    accountId: bca,
    ...o,
  });
  const balance = async () =>
    (await svc().ledger.balances()).accounts.find(a => a.id === bca)!.balance;
  return { w, ws, svc, cat, bca, food, row, balance };
}

describe('the duplicate rule', () => {
  const line = (entryId: string, day: string, amount = -25_000, accountId = 'bca') => ({
    entryId,
    accountId,
    amount,
    day,
  });
  const p = (date: string, amount = -25_000) => ({ accountId: 'bca', amount, date });

  it('matches account, signed amount and a day either side, nearest first', () => {
    const lines = [
      line('far', '2026-11-10'),
      line('next', '2026-11-13'),
      line('same', '2026-11-12'),
    ];
    expect(suggestDuplicates([p('2026-11-12')], lines)).toEqual(['same']);
    expect(suggestDuplicates([p('2026-11-14')], lines)).toEqual(['next']);
    expect(suggestDuplicates([p('2026-11-08')], lines)).toEqual([null]);
    expect(suggestDuplicates([p('2026-11-12', 25_000)], lines)).toEqual([null]);
    expect(
      suggestDuplicates([p('2026-11-12')], [line('x', '2026-11-12', -25_000, 'gopay')]),
    ).toEqual([null]);
  });

  it('offers an entry to one payment only', () => {
    expect(
      suggestDuplicates([p('2026-11-12'), p('2026-11-12')], [line('one', '2026-11-12')]),
    ).toEqual(['one', null]);
  });
});

describe('money that looks like payouts already marked PAID', () => {
  const paid = (id: string, amount: number, day = '2026-11-12', accountId = 'bca') => ({
    id,
    amount,
    day,
    accountId,
  });
  const twins = (
    amount: number,
    list: ReturnType<typeof paid>[],
    accountId: string | null = 'bca',
  ) => payoutTwins({ accountId, amount, date: '2026-11-12' }, list).map(p => p.id);

  it('adds up several payouts, into the same account, a few days either side', () => {
    const three = [paid('1', 200_000), paid('2', 150_000), paid('3', 250_000)];
    expect(twins(600_000, three)).toEqual(['1', '2', '3']);
    expect(twins(400_000, three)).toEqual(['2', '3']);
    expect(twins(640_000, three)).toEqual([]);
    expect(twins(600_000, three, 'ovo')).toEqual([]);
    expect(twins(600_000, three, null)).toHaveLength(3);
    expect(twins(200_000, [paid('late', 200_000, '2026-11-15')])).toEqual(['late']);
    expect(twins(200_000, [paid('far', 200_000, '2026-11-16')])).toEqual([]);
  });

  it('takes the fewest that fit, then the nearest day', () => {
    expect(twins(300_000, [paid('1', 100_000), paid('2', 200_000), paid('3', 300_000)])).toEqual([
      '3',
    ]);
    expect(twins(200_000, [paid('far', 200_000, '2026-11-10'), paid('near', 200_000)])).toEqual([
      'near',
    ]);
  });
});

describe('inbox service', () => {
  it('imports rows for review with the entry each may duplicate', async () => {
    const t = await workspace();
    const [coffee] = await t.svc().ledger.record([
      {
        type: 'EXPENSE',
        accountId: t.bca,
        categoryId: t.food,
        amount: 25_000,
        date: '2026-11-10',
        merchant: 'kopi senja',
      },
    ]);
    const r = await t
      .svc()
      .inbox.importRows([
        t.row('2026-11-09', -32_000, 'Nasi padang', { categoryId: t.food }),
        t.row('2026-11-10', -25_000, 'KOPI SENJA'),
        t.row('2026-11-11', 9_500_000, 'Gaji', { note: 'November' }),
      ]);
    expect(r).toMatchObject({ added: 3, skipped: 0 });

    const list = await t.svc().inbox.list();
    expect(list.waiting).toBe(3);
    expect(list.items).toEqual([
      expect.objectContaining({
        date: '2026-11-09',
        amount: -32_000,
        merchant: 'Nasi padang',
        categoryId: t.food,
        importId: r.importId,
        suggested: null,
      }),
      expect.objectContaining({
        merchant: 'KOPI SENJA',
        suggested: { entryId: coffee, date: '2026-11-10', merchant: 'kopi senja' },
      }),
      expect.objectContaining({ amount: 9_500_000, note: 'November', suggested: null }),
    ]);
    expect(list.imports).toEqual([
      expect.objectContaining({ id: r.importId, rows: 3, review: 3, added: 0 }),
    ]);
    // Nothing is saved until it is reviewed.
    expect(await t.balance()).toBe(5_000_000 - 25_000);
  });

  it('adds nothing when the same file comes in again, but keeps two identical rows of one file', async () => {
    const t = await workspace();
    const rows = [t.row('2026-11-10', -18_000, 'Parkir'), t.row('2026-11-10', -18_000, 'parkir')];
    expect(await t.svc().inbox.importRows(rows)).toMatchObject({ added: 2, skipped: 0 });
    expect(
      await t.svc().inbox.importRows([...rows, t.row('2026-11-11', -5_000, 'Parkir')]),
    ).toMatchObject({ added: 1, skipped: 2 });
    expect((await t.svc().inbox.list()).waiting).toBe(3);
  });

  it("refuses unreal dates, a person's tab and a category of the wrong kind", async () => {
    const t = await workspace();
    const tab = await t.svc().accounts.create({ name: 'Andi', kind: 'IOU' });
    const imports = (row: object) =>
      t.svc().inbox.importRows([{ ...t.row('2026-11-10', -1), ...row }]);
    await expect(imports({ date: '2026-02-30' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(imports({ accountId: tab.id })).rejects.toMatchObject({ code: 'INBOX_ACCOUNT' });
    await expect(imports({ accountId: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(imports({ categoryId: await t.cat('Salary') })).rejects.toMatchObject({
      code: 'WRONG_CATEGORY_KIND',
    });
    expect((await t.svc().inbox.list()).waiting).toBe(0);
  });

  it('add saves an entry, link saves none, dismiss drops it; each only once', async () => {
    const t = await workspace();
    const [lunch] = await t.svc().ledger.record([
      {
        type: 'EXPENSE',
        accountId: t.bca,
        categoryId: t.food,
        amount: 40_000,
        date: '2026-11-10',
      },
    ]);
    await t
      .svc()
      .inbox.importRows([
        t.row('2026-11-09', -32_000, 'Nasi padang'),
        t.row('2026-11-10', -40_000, 'Lunch'),
        t.row('2026-11-11', 500_000, 'Refund'),
        t.row('2026-11-11', -7_000, 'Junk'),
      ]);
    const [nasi, dup, refund, junk] = (await t.svc().inbox.list()).items;

    await t.svc().inbox.update(nasi.id, { categoryId: t.food });
    await t.svc().inbox.add(nasi.id);
    await t.svc().inbox.link(dup.id);
    await t.svc().inbox.add(refund.id);
    await t.svc().inbox.dismiss(junk.id);

    expect(await t.balance()).toBe(5_000_000 - 40_000 - 32_000 + 500_000);
    const { items } = await t.svc().ledger.listEntries({ limit: 10 });
    const commands = items.map(e => e.command);
    expect(commands).toContainEqual(
      expect.objectContaining({
        type: 'EXPENSE',
        amount: 32_000,
        merchant: 'Nasi padang',
        categoryId: t.food,
        date: '2026-11-09',
      }),
    );
    expect(commands).toContainEqual(
      expect.objectContaining({
        type: 'INCOME',
        amount: 500_000,
        categoryId: await t.cat('Other income'),
      }),
    );
    expect(items.filter(e => e.id === lunch)).toHaveLength(1);

    const list = await t.svc().inbox.list();
    expect(list.waiting).toBe(0);
    expect(list.imports[0]).toMatchObject({ rows: 4, review: 0, added: 2 });
    await expect(t.svc().inbox.add(nasi.id)).rejects.toMatchObject({ code: 'INBOX_DONE' });
    await expect(t.svc().inbox.link(refund.id)).rejects.toMatchObject({ code: 'INBOX_DONE' });
    await expect(t.svc().inbox.dismiss('nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('link needs a suggestion, and a suggestion whose entry was deleted is gone', async () => {
    const t = await workspace();
    const [lunch] = await t.svc().ledger.record([
      {
        type: 'EXPENSE',
        accountId: t.bca,
        categoryId: t.food,
        amount: 40_000,
        date: '2026-11-10',
      },
    ]);
    await t.svc().inbox.importRows([t.row('2026-11-10', -40_000), t.row('2026-11-10', -1_000)]);
    const [dup, plain] = (await t.svc().inbox.list()).items;
    await expect(t.svc().inbox.link(plain.id)).rejects.toMatchObject({ code: 'NO_SUGGESTION' });
    await t.svc().ledger.remove(lunch);
    expect((await t.svc().inbox.list()).items[0].suggested).toBeNull();
    await expect(t.svc().inbox.link(dup.id)).rejects.toMatchObject({ code: 'NO_SUGGESTION' });
  });

  it('adds all unmatched in one go and leaves the matched ones', async () => {
    const t = await workspace();
    await t.svc().ledger.record([
      {
        type: 'EXPENSE',
        accountId: t.bca,
        categoryId: t.food,
        amount: 40_000,
        date: '2026-11-10',
      },
    ]);
    const rows = Array.from({ length: 120 }, (_, i) =>
      t.row('2026-11-05', -(1_000 + i), `Shop ${i}`),
    );
    await t.svc().inbox.importRows([...rows, t.row('2026-11-10', -40_000, 'Lunch')]);
    expect(await t.svc().inbox.addAll()).toBe(120);
    const list = await t.svc().inbox.list();
    expect(list.waiting).toBe(1);
    expect(list.items[0].merchant).toBe('Lunch');
    const spent = rows.reduce((s, r) => s - r.amount, 0);
    expect(await t.balance()).toBe(5_000_000 - 40_000 - spent);
  });

  it('undoes an import: its entries and items go, linked entries stay', async () => {
    const t = await workspace();
    const [lunch] = await t.svc().ledger.record([
      {
        type: 'EXPENSE',
        accountId: t.bca,
        categoryId: t.food,
        amount: 40_000,
        date: '2026-11-10',
      },
    ]);
    const first = await t.svc().inbox.importRows([t.row('2026-11-01', -9_000, 'Kept')]);
    await t.svc().inbox.addAll(first.importId);
    const second = await t
      .svc()
      .inbox.importRows([
        t.row('2026-11-09', -32_000, 'Nasi padang'),
        t.row('2026-11-10', -40_000, 'Lunch'),
        t.row('2026-11-11', -7_000, 'Waiting'),
      ]);
    const [nasi, dup] = (await t.svc().inbox.list()).items;
    await t.svc().inbox.add(nasi.id);
    await t.svc().inbox.link(dup.id);

    expect(await t.svc().inbox.undoImport(second.importId)).toEqual({ removedEntries: 1 });
    expect(await t.balance()).toBe(5_000_000 - 40_000 - 9_000);
    const { items } = await t.svc().ledger.listEntries({ limit: 10 });
    expect(items.some(e => e.id === lunch)).toBe(true);
    const list = await t.svc().inbox.list();
    expect(list.waiting).toBe(0);
    expect(list.imports.map(i => i.id)).toEqual([first.importId]);
    await expect(t.svc().inbox.undoImport(second.importId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('keeps the Inbox apart per workspace and clears it for a deleted account', async () => {
    const t = await workspace();
    const r = await t.svc().inbox.importRows([t.row('2026-11-10', -1_000)]);
    const [item] = (await t.svc().inbox.list()).items;
    const { workspaceId: other } = await t.w.repos.workspaces.ensure('someone@else');
    expect((await t.w.svc(other).inbox.list()).waiting).toBe(0);
    await expect(t.w.svc(other).inbox.add(item.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(t.w.svc(other).inbox.undoImport(r.importId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await t.svc().accounts.remove(t.bca);
    expect((await t.svc().inbox.list()).waiting).toBe(0);
  });
});

describe('capture from a photo', () => {
  const QRIS = [
    'Pembayaran QRIS berhasil',
    'Kamu membayar',
    'Rp 25.000',
    'ke',
    'Kopi Senja',
    'Waktu 10 Nov 2026, 09.41',
    'No. referensi 2610 0409 4127',
  ].join('\n');
  const hash = 'a'.repeat(64);

  it('reads the text into a payment waiting for review, with the entry it may duplicate', async () => {
    const t = await workspace();
    const [coffee] = await t.svc().ledger.record([
      {
        type: 'EXPENSE',
        accountId: t.bca,
        categoryId: t.food,
        amount: 25_000,
        date: '2026-11-10',
      },
    ]);
    const r = await t.svc().inbox.capture({ source: 'UPLOAD', rawText: QRIS, contentHash: hash });
    expect(r).toMatchObject({ kind: 'TRANSACTION', read: true });
    const [item] = (await t.svc().inbox.list()).items;
    expect(item).toMatchObject({
      id: r.id,
      source: 'UPLOAD',
      kind: 'TRANSACTION',
      date: '2026-11-10',
      amount: -25_000,
      merchant: 'Kopi Senja',
      accountId: null,
      suggested: { entryId: coffee },
    });
    expect(await t.balance()).toBe(5_000_000 - 25_000);
  });

  it('refuses the same picture or the same reference twice', async () => {
    const t = await workspace();
    const capture = (o: object) =>
      t.svc().inbox.capture({ source: 'UPLOAD', rawText: QRIS, contentHash: hash, ...o });
    await capture({});
    await expect(capture({})).rejects.toThrow(/UNIQUE/);
    await expect(capture({ contentHash: 'b'.repeat(64) })).rejects.toThrow(/UNIQUE/);
    expect((await t.svc().inbox.list()).waiting).toBe(1);
  });

  it('needs an account before it can be added; the form can correct what was read', async () => {
    const t = await workspace();
    const { id } = await t.svc().inbox.capture({ source: 'UPLOAD', rawText: QRIS });
    await expect(t.svc().inbox.add(id)).rejects.toMatchObject({ code: 'INBOX_INCOMPLETE' });
    expect(await t.svc().inbox.addAll()).toBe(0);
    await t.svc().inbox.add(id, {
      type: 'EXPENSE',
      accountId: t.bca,
      categoryId: t.food,
      amount: 26_000,
      date: '2026-11-10',
      merchant: 'Kopi Senja',
    });
    expect(await t.balance()).toBe(5_000_000 - 26_000);
    expect((await t.svc().inbox.list()).waiting).toBe(0);
  });

  it('keeps a photo it could not read, for the form', async () => {
    const t = await workspace();
    const r = await t
      .svc()
      .inbox.capture({ source: 'UPLOAD', rawText: 'blurry', accountId: t.bca });
    expect(r.read).toBe(false);
    expect((await t.svc().inbox.list()).items[0]).toMatchObject({
      amount: null,
      date: '2026-11-12',
      accountId: t.bca,
    });
    await expect(t.svc().inbox.add(r.id)).rejects.toMatchObject({ code: 'INBOX_INCOMPLETE' });
  });

  it('turns a balance screen into a balance check on the account picked', async () => {
    const t = await workspace();
    const { id, kind } = await t.svc().inbox.capture({
      source: 'UPLOAD',
      rawText: 'Mandiri e-money\nSaldo\nRp 4.900.000',
    });
    expect(kind).toBe('BALANCE');
    const tab = await t.svc().accounts.create({ name: 'Andi', kind: 'IOU' });
    await expect(t.svc().inbox.update(id, { accountId: tab.id })).rejects.toMatchObject({
      code: 'INBOX_ACCOUNT',
    });
    await t.svc().inbox.update(id, { accountId: t.bca });
    await t.svc().inbox.add(id);
    expect(await t.balance()).toBe(4_900_000);
    expect((await t.svc().inbox.list()).waiting).toBe(0);
  });
});

describe('money in from a project', () => {
  /** Three projects running since 29 Oct (due 12 Nov, today): 5% of 4jt, 3jt and 5jt = 200rb, 150rb and 250rb. */
  async function running() {
    const t = await workspace();
    const make = (name: string, amount: number, o: object = {}) =>
      t.svc().projects.create({
        name,
        amount,
        fromAccountId: null,
        ratePct: 5,
        roundDays: 14,
        mode: 'RECURRING',
        paysIntoId: t.bca,
        startedOn: '2026-10-29',
        ...o,
      });
    const ids = [
      await make('Lele', 4_000_000),
      await make('Kopi', 3_000_000),
      await make('Sewa', 5_000_000),
    ];
    const cards = async () => (await t.svc().inbox.list()).items;
    const arrive = async (...rows: ReturnType<typeof t.row>[]) => {
      await t.svc().inbox.importRows(rows);
      return cards();
    };
    const project = async (id: string) =>
      (await t.svc().projects.list()).items.find(p => p.id === id)!;
    const pay = (projectId: string, share: number, o: object = {}) => ({
      projectId,
      share,
      paidOn: '2026-11-12',
      paysIntoId: t.bca,
      ...o,
    });
    return { ...t, make, ids, cards, arrive, project, pay };
  }

  it('one transfer pays three projects and the card, in one write', async () => {
    const t = await running();
    const [card] = await t.arrive(t.row('2026-11-12', 640_000, 'Budi'));
    expect(card).toMatchObject({ payable: true, suggested: null, payouts: null });
    const [lele, kopi, sewa] = t.ids;
    await t
      .svc()
      .inbox.paid(card.id, [
        t.pay(lele, 200_000),
        t.pay(kopi, 150_000, { topUp: { amount: 1_000_000, fromAccountId: t.bca } }),
        t.pay(sewa, 290_000),
      ]);
    expect(await t.cards()).toEqual([]);
    expect(await t.balance()).toBe(5_000_000 + 640_000 - 1_000_000);
    expect((await t.project(lele)).current).toMatchObject({ no: 2, startsOn: '2026-11-12' });
    expect((await t.project(kopi)).current).toMatchObject({ principal: 4_000_000 });
    expect((await t.project(sewa)).earned).toBe(290_000);
    await expect(t.svc().inbox.paid(card.id, [t.pay(lele, 1)])).rejects.toThrow('Already reviewed');
    // Each project can still take its own payout back.
    await t.svc().projects.unpaid(sewa);
    expect((await t.project(lele)).earned).toBe(200_000);
    expect(await t.balance()).toBe(5_000_000 + 350_000 - 1_000_000);
  });

  it('writes nothing when one of them is refused', async () => {
    const t = await running();
    const [card] = await t.arrive(t.row('2026-11-12', 350_000));
    const young = await t.make('Baru', 1_000_000, { startedOn: '2026-11-12' });
    const early = t.pay(young, 150_000, { paidOn: '2026-11-11' });
    await expect(t.svc().inbox.paid(card.id, [t.pay(t.ids[0], 200_000), early])).rejects.toThrow(
      'before this round of Baru',
    );
    await expect(
      t.svc().inbox.paid(card.id, [t.pay(t.ids[0], 200_000), t.pay(t.ids[0], 150_000)]),
    ).rejects.toThrow('once at a time');
    expect((await t.project(t.ids[0])).earned).toBe(0);
    expect(await t.cards()).toHaveLength(1);
  });

  it('PAID by hand first, one or three: the card says it is already logged, whichever came first', async () => {
    const t = await running();
    // The card is there before PAID is tapped.
    const [before] = await t.arrive(t.row('2026-11-11', 600_000, 'Budi'));
    expect(before.payouts).toBeNull();
    for (const [n, share] of [200_000, 150_000, 250_000].entries())
      await t.svc().projects.paid(t.ids[n], { paidOn: '2026-11-12', share });
    const [card] = await t.cards();
    expect(card.payouts).toEqual({ date: '2026-11-12', projects: ['Lele', 'Kopi', 'Sewa'] });
    expect((await t.svc().inbox.list()).addable).toBe(0);
    await t.svc().inbox.link(card.id);
    expect(await t.cards()).toEqual([]);
    expect(await t.balance()).toBe(5_600_000);
    // That money is spoken for: the same amount again from the same source is new money.
    const [again] = await t.arrive(t.row('2026-11-12', 600_000, 'Budi'));
    expect(again.payouts).toBeNull();
    await expect(t.svc().inbox.link(again.id)).rejects.toThrow('Nothing to link');
  });

  it('a payout that has its card is found again from another source, never from the same one', async () => {
    const t = await running();
    await t.svc().inbox.saveApp('MYBCA', t.bca);
    const notify = async () => {
      const text = 'You received IDR 2,100,000.00 from BUDI at Account Transfer category.';
      await t.svc().inbox.banner({ app: 'MYBCA', text });
      return (await t.cards())[0];
    };
    const last = await t.make('Tuna', 2_000_000, { mode: 'FIXED' });
    await t.svc().inbox.paid((await notify()).id, [t.pay(last, 100_000)]);
    for (const id of t.ids) await t.svc().projects.remove(id, { toAccountId: null });
    const paid = await t.balance();

    // Nothing runs any more, so only the match keeps the bank's spreadsheet from adding that money twice.
    const [row] = await t.arrive(t.row('2026-11-13', 2_100_000, 'TRSF BUDI'));
    expect(row).toMatchObject({
      payable: false,
      payouts: { date: '2026-11-12', projects: ['Tuna'] },
    });
    expect(await t.svc().inbox.addAll()).toBe(0);
    await t.svc().inbox.link(row.id);
    expect(await t.balance()).toBe(paid);
    // The spreadsheet has it now: the same amount in it once more is other money.
    expect((await t.arrive(t.row('2026-11-13', 2_100_000, 'TRSF ANI')))[0].payouts).toBeNull();
  });

  it('a share with money back is compared whole, and equal payouts go to one card each', async () => {
    const t = await running();
    await t.svc().projects.withdraw(t.ids[0], { amount: 1_000_000 });
    await t.svc().projects.paid(t.ids[0], { paidOn: '2026-11-12', share: 200_000 });
    const items = await t.arrive(
      t.row('2026-11-12', 1_200_000, 'Budi'),
      t.row('2026-11-12', 200_000, 'Ani'),
      t.row('2026-11-12', 1_200_000, 'Caca'),
    );
    expect(items.map(i => i.payouts?.projects ?? null)).toEqual([['Lele'], null, null]);
  });

  it('asks only for money a running project could have paid, and Add all leaves that to you', async () => {
    const t = await running();
    const card = (
      await t.svc().accounts.create({
        name: 'Card',
        kind: 'CREDIT_CARD',
        creditLimit: 1,
        statementDay: 20,
        dueDay: 5,
      })
    ).id;
    const items = await t.arrive(
      t.row('2026-10-20', 90_000, 'Before any round'),
      t.row('2026-11-11', -25_000, 'Kopi'),
      t.row('2026-11-11', 70_000, 'Refund', { accountId: card }),
      t.row('2026-11-12', 80_000, 'Budi'),
    );
    expect(items.map(i => i.payable)).toEqual([false, false, false, true]);
    expect((await t.svc().inbox.list()).addable).toBe(3);
    expect(await t.svc().inbox.addAll()).toBe(3);
    const [left] = await t.cards();
    expect(left.merchant).toBe('Budi');
    // "Normal income" is Add, as before.
    await t.svc().inbox.add(left.id);
    expect(await t.cards()).toEqual([]);
  });

  it('undoing an import leaves the payouts: they are taken back on the project', async () => {
    const t = await running();
    const [card] = await t.arrive(t.row('2026-11-12', 200_000));
    await t.svc().inbox.paid(card.id, [t.pay(t.ids[0], 200_000)]);
    const { imports } = await t.svc().inbox.list();
    expect(await t.svc().inbox.undoImport(imports[0].id)).toEqual({ removedEntries: 0 });
    expect((await t.project(t.ids[0])).earned).toBe(200_000);
    // The payout lets go of the card that went, so the same file brought in again finds it already logged.
    const [again] = await t.arrive(t.row('2026-11-12', 200_000));
    expect(again.payouts).toEqual({ date: '2026-11-12', projects: ['Lele'] });
    await t.svc().inbox.link(again.id);
    expect(await t.balance()).toBe(5_200_000);
  });
});
