// Payment notifications (catch-notification slice 0): the sentences are the real ones caught on the owner's
// iPhone on 2026-11-30 / 2026-12-01 (names masked by the bank itself), then the service against SQLite.
import { describe, expect, it } from 'vitest';
import { pairUp, readBanner } from '../src/domain/banner';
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
    await svc().accounts.update(bca, { provider: 'MYBCA' });
    await svc().accounts.update(ovo, { provider: 'OVO' });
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

  it('an app goes to one account: picking another moves it', async () => {
    const { w, ws, svc, bca } = await setup();
    const other = (await svc().accounts.create({ name: 'BCA 2', kind: 'BANK' })).id;
    await svc().accounts.update(other, { provider: 'mybca' });
    const accounts = (await w.repos.accounts.list(ws)).filter(a => a.provider === 'MYBCA');
    expect(accounts.map(a => a.id)).toEqual([other]);
    expect(bca).not.toBe(other);
  });

  it('with no account picked the item waits without one', async () => {
    const { svc, bca } = await setup();
    await svc().accounts.update(bca, { provider: null });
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
    expect(await svc().inbox.count()).toBe(1);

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
});
