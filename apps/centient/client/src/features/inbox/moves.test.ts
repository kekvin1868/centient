// The Inbox shows a top-up's paired banners as one card only when both sides are there.
import { describe, expect, it } from 'vitest';
import type { InboxItem } from '../../models/inbox';
import { movesOf } from './MoveCard';

const item = (id: string, app: string, amount: number, pairId: string | null) =>
  ({ id, app, amount, pairId }) as InboxItem;

describe('top-up cards', () => {
  it('needs the bank side and the top-up; the fee rides along', () => {
    const top = item('top', 'OVO', 10_000, 'top');
    const out = item('out', 'MYBCA', -10_000, 'top');
    const fee = item('fee', 'OVO', -1000, 'top');
    expect(movesOf([top, fee, out]).get('top')).toEqual({ topup: top, out, fee });
    expect(movesOf([top, fee]).size).toBe(0);
    expect(movesOf([item('x', 'OVO', -20_000, null)]).size).toBe(0);
  });
});
