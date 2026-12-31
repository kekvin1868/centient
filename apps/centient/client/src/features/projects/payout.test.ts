import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShownProject } from '../../models/project';
import { blankPay, paidRow, workOut, type Pay } from './payout';

/** Rp5.000.000 at 5% for 14 days, due 8 Dec. */
const project = (o: object = {}, round: object = {}) => {
  const current = {
    no: 3,
    startsOn: '2026-11-24',
    dueOn: '2026-12-08',
    principal: 5_000_000,
    expected: 250_000,
    withdrawal: null,
    ...round,
  };
  return {
    id: 'p',
    currency: 'IDR',
    ratePct: 5,
    roundDays: 14,
    mode: 'RECURRING',
    current,
    rounds: [current],
    ...o,
  } as unknown as ShownProject;
};
const pay = (o: Partial<Pay> = {}): Pay => ({ ...blankPay('bca'), ...o });

describe('one payout worked out', () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-11T03:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('late money leaves the dates alone, early money moves the next round forward', () => {
    expect(workOut(project(), pay(), '2026-12-11')).toMatchObject({
      share: 250_000,
      from: '2026-12-08',
      to: '2026-12-22',
      error: null,
    });
    expect(workOut(project(), pay(), '2026-12-04')).toMatchObject({
      from: '2026-12-04',
      to: '2026-12-18',
    });
  });

  it('the share is what arrived less the money back, until it is typed', () => {
    const asked = project({}, { withdrawal: { amount: 2_500_000 } });
    expect(workOut(asked, pay(), '2026-12-08', 2_760_000)).toMatchObject({
      share: 260_000,
      back: 2_500_000,
      total: 2_760_000,
    });
    // All back picked after: the same money, now mostly the project's own.
    const arrived = 5_250_000;
    expect(workOut(project(), pay(), '2026-12-08', arrived).share).toBe(arrived);
    const all = workOut(project(), pay({ allBack: true }), '2026-12-08', arrived);
    expect(all).toMatchObject({ share: 250_000, total: arrived, closes: true });
    // The share came alone, the rest is still on its way: never below 0.
    expect(workOut(asked, pay(), '2026-12-08', 200_000).share).toBe(0);
    expect(workOut(asked, pay({ share: 200_000 }), '2026-12-08', 200_000).share).toBe(200_000);
  });

  it('says what is missing', () => {
    const error = (o: Partial<Pay>, on = '2026-12-08') => workOut(project(), pay(o), on).error;
    expect(error({ share: null })).toBe('Enter the share');
    expect(error({ top: 'other' })).toBe('Enter the top up');
    expect(error({}, '2026-11-23')).toMatch('before this round started');
    expect(error({}, '2026-12-12')).toMatch("can't be after today");
  });

  it('is saved as it was shown', () => {
    const p = project();
    const typed = pay({ top: 'jt', share: 300_000 });
    const row = paidRow(p, typed, workOut(p, typed, '2026-12-08'), '2026-12-08', 'ovo');
    expect(row.json).toEqual({
      id: typed.id,
      paidOn: '2026-12-08',
      share: 300_000,
      paysIntoId: 'ovo',
      topUp: { amount: 1_000_000, fromAccountId: 'bca' },
    });
  });
});
