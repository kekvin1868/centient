// Payment notifications (catch-notification slice 0): the sentences are the real ones caught on the owner's
// iPhone on 2026-11-30 / 2026-12-01 (names masked by the bank itself), then the service against SQLite.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CLEAR_SKIPPED, clearSkipped } from '../src/cron';
import {
  amountIn,
  appKey,
  appOf,
  pairUp,
  readAnyBanner,
  readBanner,
  readPayment,
} from '../src/domain/banner';
import { migrationsSql, testD1 } from './d1shim';
import { world } from './world';

const BCA_SPENT = 'Financial Diary\nYou spent IDR 1,000.00 at Account Transfer.';
const BCA_TOPUP = 'Financial Diary\nYou spent IDR 10,000.00 at Payment.';
const BCA_IN =
  'Financial Diary\nYou received IDR 1,000.00 from ****AEL\n****ONO at Account Transfer category.';
const OVO_GRAB = 'OVO\nPembayaran di Grab sebesar Rp15.000.';
const OVO_WARTEG =
  'OVO\nYay, pembayaran sebesar Rp20.000 di warteg Mamoka Bahari, PAL telah berhasil 🥳✨';
const OVO_TOPUP = 'OVO\nTop up sebesar Rp10.000 melalui Bank BCA, telah berhasil';
const OVO_FEE = 'OVO\nRp1.000 telah dipotong dari OVO Cash untuk biaya top up dari Bank BCA';
const PROMOS = [
  'Potongan harganya langsung💸\nGak pake lama, pulsa dan harganya langsung dipotong',
  'OVO\nAnda telah mendapatkan 45 OVO Points dari Grab',
  'Butuh Dana Mendesak? Ambil Limit Pinjaman Hingga 100JT\nTenor sampai 12x cicil.',
  'Udah ganti bulan aja nih 🗓️\nBerarti saatnya isi token PLN! Yuk, mumpung banyak promo~',
  '',
];

describe('reading a banner', () => {
  it('reads myBCA money out and in; a transfer or a top-up names no shop', () => {
    expect(readBanner('MYBCA', BCA_SPENT)).toMatchObject({
      amount: 1000,
      direction: 'OUT',
      kind: 'PAYMENT',
      merchant: null,
    });
    expect(readBanner('MYBCA', BCA_TOPUP)).toMatchObject({ amount: 10_000, merchant: null });
    expect(readBanner('MYBCA', 'You spent IDR 52,500.00 at KOPI KENANGAN.')).toMatchObject({
      amount: 52_500,
      merchant: 'KOPI KENANGAN',
    });
    expect(readBanner('MYBCA', BCA_IN)).toMatchObject({
      amount: 1000,
      direction: 'IN',
      note: 'From ****AEL ****ONO',
    });
  });

  it('reads OVO payments, a top-up and its fee', () => {
    expect(readBanner('OVO', OVO_GRAB)).toMatchObject({ amount: 15_000, merchant: 'Grab' });
    expect(readBanner('OVO', OVO_WARTEG)).toMatchObject({
      amount: 20_000,
      direction: 'OUT',
      merchant: 'warteg Mamoka Bahari, PAL',
    });
    expect(readBanner('OVO', OVO_TOPUP)).toMatchObject({
      amount: 10_000,
      direction: 'IN',
      kind: 'TOPUP',
      bank: 'BCA',
    });
    expect(readBanner('OVO', OVO_FEE)).toMatchObject({
      amount: 1000,
      direction: 'OUT',
      kind: 'FEE',
    });
  });

  it('leaves promos, points and loan offers alone, and one app never reads the other', () => {
    for (const p of PROMOS) {
      expect(readBanner('OVO', p)).toBeNull();
      expect(readBanner('MYBCA', p)).toBeNull();
    }
    expect(readBanner('OVO', BCA_SPENT)).toBeNull();
    expect(readBanner('MYBCA', OVO_GRAB)).toBeNull();
  });
});

describe('a banner from either app (one automation sends them all)', () => {
  it('tells the app by the sentence', () => {
    for (const text of [BCA_SPENT, BCA_TOPUP, BCA_IN])
      expect(readAnyBanner(text)?.app).toBe('MYBCA');
    for (const text of [OVO_GRAB, OVO_WARTEG, OVO_TOPUP, OVO_FEE])
      expect(readAnyBanner(text)?.app).toBe('OVO');
    for (const text of PROMOS) expect(readAnyBanner(text)).toBeNull();
  });

  it('finds the amount of a promo, however it is written; points and "Hingga 100JT" name none', () => {
    expect(amountIn('Diskon Rp50.000 buat kamu')).toBe(50_000);
    expect(amountIn('Diskon Rp50rb buat kamu')).toBe(50_000);
    expect(amountIn('Limit naik jadi Rp1,5jt')).toBe(1_500_000);
    expect(amountIn('IDR 52,500.00')).toBe(52_500);
    expect(amountIn('Rp 1.250.000,00')).toBe(1_250_000);
    expect(amountIn('Rp50000')).toBe(50_000);
    for (const text of PROMOS) expect(amountIn(text)).toBeNull();
  });
});

// Made-up sentences in the way these apps write (no real ones were caught yet): the reader goes by words, not apps.
describe('a payment from any other app', () => {
  it.each([
    ['Pembayaran Rp25.000 ke KOPI KENANGAN berhasil', -25_000, 'KOPI KENANGAN', null],
    [
      'Transaksi QRIS sebesar Rp 52.500,00 di Warung Bu Sri telah berhasil.',
      -52_500,
      'Warung Bu Sri',
      null,
    ],
    ['You paid IDR 99,000.00 to Netflix', -99_000, 'Netflix', null],
    ['Transfer Rp50.000 ke Andi dari rekening utama berhasil', -50_000, 'Andi', null],
    ['Kamu menerima Rp100.000 dari Budi Santoso.', 100_000, null, 'From Budi Santoso'],
    ['Transfer masuk Rp1.000.000 dari PT MAJU telah diterima', 1_000_000, null, 'From PT MAJU'],
    ['Pembayaran Rp25.000 ke KFC berhasil. Sisa saldo Rp1.200.000', -25_000, 'KFC', null],
    [
      'Sisa saldo Rp1.200.000 setelah pembayaran Rp25.000 berhasil',
      -25_000,
      null,
      expect.any(String),
    ],
    // A receipt that ends by selling something is still a receipt.
    ['Pembayaran Rp15.000 ke Grab berhasil! Yuk, cek promo lainnya.', -15_000, 'Grab', null],
  ])('%s', (text, amount, merchant, note) => {
    const b = readPayment(text)!;
    expect(b.direction === 'OUT' ? -b.amount : b.amount).toBe(amount);
    expect(b).toMatchObject({ merchant, note });
  });

  it.each([
    ...PROMOS,
    'Diskon Rp50.000 buat kamu, klaim sekarang!',
    'Bayar pakai QRIS, cashback hingga Rp20.000',
    'Tagihan kartu kredit Rp1.500.000 jatuh tempo besok',
    'Pembayaran Rp25.000 ke KFC gagal',
    'Menunggu pembayaran Rp25.000',
    'Kode OTP untuk transaksi Rp25.000: 123456. Telah dikirim',
    'Pinjaman Rp5.000.000 telah disetujui',
  ])('is no payment: %s', text => expect(readPayment(text)).toBeNull());

  it('tells the app by its name, else by the only one it can be', () => {
    const list = ['MYBCA', 'OVO', 'GoPay', 'DANA'];
    expect(appOf('Pembayaran GoPay Rp25.000 berhasil', list)).toBe('GoPay');
    expect(appOf('Dana masuk Rp25.000', list)).toBeNull(); // "dana" is money, DANA is an app
    expect(appOf('Pembayaran Rp25.000 berhasil', list)).toBeNull();
    expect(appOf('Pembayaran Rp25.000 berhasil', ['MYBCA', 'GoPay'])).toBe('GoPay'); // myBCA writes IDR
    expect(appOf('QRIS payment of IDR 52,500.00', ['MYBCA', 'OVO'])).toBe('MYBCA');
    expect(appKey(' my bca ')).toBe('MYBCA');
    expect(appKey('  Livin  by Mandiri ')).toBe('Livin by Mandiri');
  });
});

describe('pairing a top-up', () => {
  const c = (
    id: string,
    app: string,
    amount: number,
    kind: 'PAYMENT' | 'TOPUP' | 'FEE',
    pairId: string | null = null,
  ) => ({
    id,
    app,
    amount,
    kind,
    pairId,
    bank: kind === 'PAYMENT' ? null : 'BCA',
  });

  it('a top-up takes the bank payment of the same amount and the fee waiting before it', () => {
    const recent = [c('out', 'MYBCA', -10_000, 'PAYMENT'), c('fee', 'OVO', -1000, 'FEE')];
    expect(pairUp(c('top', 'OVO', 10_000, 'TOPUP'), recent)).toEqual({
      pairId: 'top',
      ids: ['top', 'out', 'fee'],
    });
    expect(
      pairUp(c('top', 'OVO', 10_000, 'TOPUP'), [c('x', 'MYBCA', -9000, 'PAYMENT')]),
    ).toBeNull();
  });

  it('the real order (top-up, fee, bank): the bank side makes the move and brings the fee', () => {
    const top = c('top', 'OVO', 10_000, 'TOPUP');
    const fee = c('fee', 'OVO', -1000, 'FEE');
    // No bank side yet: nothing pairs, so a missed myBCA banner leaves two plain cards.
    expect(pairUp(fee, [top])).toBeNull();
    expect(pairUp(c('out', 'MYBCA', -10_000, 'PAYMENT'), [fee, top])).toEqual({
      pairId: 'top',
      ids: ['out', 'top', 'fee'],
    });
    // A fee after the move formed joins it, once.
    const moved = [
      c('top', 'OVO', 10_000, 'TOPUP', 'top'),
      c('out', 'MYBCA', -10_000, 'PAYMENT', 'top'),
    ];
    expect(pairUp(fee, moved)).toEqual({ pairId: 'top', ids: ['fee', 'top'] });
    expect(pairUp(fee, [...moved, c('f0', 'OVO', -1000, 'FEE', 'top')])).toBeNull();
    // A taken top-up takes no second bank payment; an OVO payment of the same amount is not the bank's side.
    expect(pairUp(c('out2', 'MYBCA', -10_000, 'PAYMENT'), moved)).toBeNull();
    expect(pairUp(c('o', 'OVO', -10_000, 'PAYMENT'), [top])).toBeNull();
  });
});

describe('catching banners', () => {
  const T0 = Date.parse('2026-12-01T08:45:00Z');
  async function setup() {
    let clock = T0;
    const w = world({ now: () => clock });
    const { workspaceId: ws } = await w.repos.workspaces.ensure('banner@test');
    const svc = () => w.svc(ws);
    const bca = (
      await svc().accounts.create({ name: 'BCA', kind: 'BANK', openingBalance: 500_000 })
    ).id;
    const ovo = (await svc().accounts.create({ name: 'OVO', kind: 'EWALLET', openingBalance: 0 }))
      .id;
    await svc().inbox.saveApp('myBCA', bca);
    await svc().inbox.saveApp('OVO', ovo);
    const later = (minutes: number) => (clock += minutes * 60_000);
    const balance = async (id: string) =>
      (await svc().ledger.balances()).accounts.find(a => a.id === id)!.balance;
    return { w, ws, svc, bca, ovo, later, balance };
  }

  it('keeps a payment for review on the app’s account, and drops a promo', async () => {
    const { svc, ovo } = await setup();
    expect(await svc().inbox.banner({ app: 'OVO', text: PROMOS[2] })).toEqual({
      status: 'ignored',
    });
    const r = await svc().inbox.banner({ app: 'OVO', text: OVO_WARTEG });
    expect(r).toMatchObject({ status: 'review', summary: 'Rp20.000 · warteg Mamoka Bahari, PAL' });
    const { items, waiting } = await svc().inbox.list();
    expect(waiting).toBe(1);
    expect(items[0]).toMatchObject({
      amount: -20_000,
      accountId: ovo,
      app: 'OVO',
      pairId: null,
      date: '2026-12-01',
      merchant: 'warteg Mamoka Bahari, PAL',
    });
  });

  it('the same banner sent again at the same moment is a duplicate', async () => {
    const { svc } = await setup();
    const b = { app: 'OVO' as const, text: OVO_GRAB, at: '2026-11-30T22:32:00+07:00' };
    await svc().inbox.banner(b);
    await expect(svc().inbox.banner(b)).rejects.toThrow(/UNIQUE/);
  });

  it('the list of apps is the person’s own: add, move to another account, remove', async () => {
    const { svc, bca, ovo } = await setup();
    await svc().inbox.saveApp('GoPay', ovo); // two apps may share an account
    await svc().inbox.saveApp('gopay', bca); // the same app again: moved, not doubled
    expect(await svc().inbox.apps()).toEqual([
      { app: 'MYBCA', accountId: bca },
      { app: 'OVO', accountId: ovo },
      { app: 'GoPay', accountId: bca },
    ]);
    await svc().inbox.removeApp('mybca');
    expect((await svc().inbox.apps()).map(a => a.app)).toEqual(['OVO', 'GoPay']);
    // An account deleted since reads as not picked.
    await svc().accounts.remove(bca);
    expect((await svc().inbox.apps())[1]).toEqual({ app: 'GoPay', accountId: null });
    await expect(svc().inbox.saveApp('DANA', 'nope')).rejects.toThrow();
  });

  it('an app’s account is also where a typed entry that names the app goes', async () => {
    const { svc, bca, ovo } = await setup();
    const typed = async (text: string) => (await svc().quickadd.parse(text))[0];
    await svc().inbox.saveApp('GoPay', bca);
    expect(await typed('kopi 25rb gopay')).toMatchObject({ accountId: bca, merchant: 'Kopi' });
    await svc().inbox.saveApp('GoPay', ovo);
    expect((await typed('kopi 25rb gopay')).accountId).toBe(ovo);
    // An account of that very name comes first, and an app that is also a shop stays a shop.
    await svc().inbox.saveApp('OVO', bca);
    expect((await typed('kopi 25rb ovo')).accountId).toBe(ovo);
    await svc().inbox.saveApp('Grab', ovo);
    expect((await typed('grab 18k')).merchant).toBe('Grab');
  });

  it('what was picked before the list existed is carried over', async () => {
    const [before, after] = migrationsSql().split('-- The apps a person lets Centient');
    const db = testD1(`${before}
      INSERT INTO workspaces (id, name) VALUES ('w', 'W');
      INSERT INTO accounts (id, workspace_id, name, kind, provider, currency_code) VALUES
        ('a', 'w', 'Main', 'BANK', 'MYBCA', 'IDR'), ('b', 'w', 'Old', 'BANK', 'GOPAY', 'IDR');
      -- ${after}`);
    expect((await db.prepare('SELECT app, account_id FROM auto_log_apps').all()).results).toEqual([
      { app: 'MYBCA', account_id: 'a' },
    ]);
  });

  it('a payment from an app added by the person waits on its account; one it can’t place asks', async () => {
    const { svc, ovo } = await setup();
    await svc().inbox.saveApp('GoPay', ovo);
    const paid = 'Pembayaran GoPay Rp25.000 ke KOPI KENANGAN berhasil';
    expect(await svc().inbox.banner({ text: paid })).toMatchObject({
      status: 'review',
      summary: 'Rp25.000 · KOPI KENANGAN',
    });
    await svc().inbox.banner({ text: 'Pembayaran Rp30.000 ke KFC berhasil' }); // OVO or GoPay?
    const { items } = await svc().inbox.list();
    expect(items.map(i => [i.app, i.accountId, i.amount, i.merchant])).toEqual([
      ['GoPay', ovo, -25_000, 'KOPI KENANGAN'],
      ['', null, -30_000, 'KFC'],
    ]);
    // Later arrivals count higher, so the app can tell what is new since the Inbox was last opened.
    expect(items[1].seq).toBeGreaterThan(items[0].seq);
    const latest = items[1].seq;
    expect(await svc().inbox.count()).toEqual({ waiting: 2, newest: latest, latest });
    // Handled, it no longer waits, but it stays seen: `latest` does not fall back.
    await svc().inbox.dismiss(items[1].id);
    expect(await svc().inbox.count()).toEqual({ waiting: 1, newest: items[0].seq, latest });
  });

  it('with no account picked the item waits without one', async () => {
    const { svc, bca } = await setup();
    await svc().inbox.saveApp('myBCA', null);
    await svc().inbox.banner({ app: 'MYBCA', text: BCA_SPENT });
    expect((await svc().inbox.list()).items[0].accountId).toBeNull();
  });

  it('a top-up pairs, then becomes one transfer and its fee', async () => {
    const { svc, bca, ovo, later, balance } = await setup();
    const top = await svc().inbox.banner({ app: 'OVO', text: OVO_TOPUP });
    expect(top.status).toBe('review');
    expect((await svc().inbox.banner({ app: 'OVO', text: OVO_FEE })).status).toBe('paired');
    later(1);
    expect((await svc().inbox.banner({ app: 'MYBCA', text: BCA_TOPUP })).status).toBe('paired');
    const { items, waiting, addable } = await svc().inbox.list();
    expect(addable).toBe(0);
    expect(items.map(i => i.pairId)).toEqual([top.id, top.id, top.id].map(String));
    // Three banners, one card: the Inbox counts it once.
    expect(waiting).toBe(1);
    expect((await svc().inbox.count()).waiting).toBe(1);

    // Add all leaves a pair alone: one by one it would be spending + income.
    expect(await svc().inbox.addAll()).toBe(0);
    await svc().inbox.move(items[2].id);
    expect((await svc().inbox.list()).waiting).toBe(0);
    expect(await balance(bca)).toBe(490_000);
    expect(await balance(ovo)).toBe(9000);
  });

  it('with the bank banner missed, a top-up and its fee are two plain cards', async () => {
    const { svc } = await setup();
    await svc().inbox.banner({ app: 'OVO', text: OVO_TOPUP });
    expect((await svc().inbox.banner({ app: 'OVO', text: OVO_FEE })).status).toBe('paired');
    const { items, waiting } = await svc().inbox.list();
    expect(items.every(i => i.pairId === null)).toBe(true);
    expect(waiting).toBe(2);
    expect((await svc().inbox.list()).addable).toBe(2);
    expect(await svc().inbox.addAll()).toBe(2);
  });

  it('banners further apart than ten minutes stay apart; No turns a pair back into two cards', async () => {
    const { svc, later } = await setup();
    await svc().inbox.banner({ app: 'MYBCA', text: BCA_TOPUP });
    later(11);
    expect((await svc().inbox.banner({ app: 'OVO', text: OVO_TOPUP })).status).toBe('review');
    expect((await svc().inbox.list()).items.every(i => i.pairId === null)).toBe(true);

    later(1);
    const out = await svc().inbox.banner({ app: 'MYBCA', text: BCA_TOPUP });
    expect(out.status).toBe('paired');
    await svc().inbox.unpair(out.id!);
    expect((await svc().inbox.list()).items.every(i => i.pairId === null)).toBe(true);
    await expect(svc().inbox.move(out.id!)).rejects.toThrow(/on its own/);
  });

  it('without the app named, each sentence lands on its own app’s account', async () => {
    const { svc, bca, ovo } = await setup();
    expect(await svc().inbox.banner({ text: OVO_GRAB })).toMatchObject({ status: 'review' });
    expect(await svc().inbox.banner({ text: BCA_SPENT })).toMatchObject({ status: 'review' });
    const { items } = await svc().inbox.list();
    expect(items.map(i => [i.app, i.accountId])).toEqual(
      expect.arrayContaining([
        ['OVO', ovo],
        ['MYBCA', bca],
      ]),
    );
  });

  it('keeps a promo with a price: listed, cleared to the History every 3 hours, gone after a week', async () => {
    const { w, svc, ovo, later } = await setup();
    const promo = {
      text: 'OVO\nDiskon Rp50.000 buat kamu, klaim sekarang!',
      at: '2026-12-01T15:45:00+07:00',
    };
    expect(await svc().inbox.banner(promo)).toEqual({ status: 'ignored' });
    expect(await svc().inbox.banner(promo)).toEqual({ status: 'ignored' }); // sent again: kept once
    for (const text of PROMOS) await svc().inbox.banner({ text });
    let { misses, last } = await svc().inbox.banners();
    expect(last).toBeNull();
    expect(misses).toEqual([
      {
        id: expect.any(String),
        app: 'OVO',
        text: promo.text,
        caughtAt: '2026-12-01T08:45:00Z',
        amount: 50_000,
        cleared: false,
      },
    ]);

    const clear = (minutes: number) => clearSkipped({ DB: w.db }, later(minutes));
    await clear(15);
    ({ misses } = await svc().inbox.banners());
    expect(misses).toMatchObject([{ amount: 50_000, cleared: true }]);
    await svc().inbox.banner({
      text: 'Voucher Rp10.000 menunggu',
      at: '2026-12-01T16:05:00+07:00',
    });
    expect((await svc().inbox.banners()).misses.map(m => m.cleared)).toEqual([false, true]);

    // Restored: it waits in the Inbox, and is in neither list.
    const { id } = await svc().inbox.addMiss(misses[0].id);
    expect((await svc().inbox.banners()).misses.map(m => m.amount)).toEqual([10_000]);
    expect((await svc().inbox.list()).items.find(i => i.id === id)).toMatchObject({
      amount: -50_000,
      accountId: ovo,
      app: 'OVO',
      date: '2026-12-01',
      note: 'OVO Diskon Rp50.000 buat kamu, klaim sekarang!',
    });
    await expect(svc().inbox.addMiss(misses[0].id)).rejects.toThrow(/no longer kept/);

    await clear(8 * 24 * 60);
    expect((await w.db.prepare('SELECT * FROM banner_misses').all()).results).toEqual([]);
  });

  it('the 3-hourly schedule in wrangler.toml is the one the Worker answers to', () => {
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    expect(toml).toContain(`"${CLEAR_SKIPPED}"`);
  });

  it('tells the last payment caught', async () => {
    const { svc, later } = await setup();
    await svc().inbox.banner({ text: OVO_GRAB });
    later(5);
    await svc().inbox.banner({ text: OVO_WARTEG });
    expect((await svc().inbox.banners()).last).toEqual({
      amount: -20_000,
      merchant: 'warteg Mamoka Bahari, PAL',
      note: null,
      app: 'OVO',
      caughtAt: '2026-12-01T08:50:00Z',
    });
  });
});
