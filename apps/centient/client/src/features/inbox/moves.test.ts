// The Inbox shows a top-up's paired banners as one card only when both sides are there.
import { describe, expect, it } from 'vitest';
import type { InboxItem } from '../../models/inbox';
import { cardsOf } from './MoveCard';

const item = (id: string, app: string, amount: number, pairId: string | null) =>
  ({ id, app, amount, pairId }) as InboxItem;

describe('Inbox cards', () => {
  const top = item('top', 'OVO', 10_000, 'top');
  const out = item('out', 'MYBCA', -10_000, 'top');
  const fee = item('fee', 'OVO', -1000, 'top');
  const lunch = item('lunch', 'OVO', -20_000, null);

  it('a complete top-up is one move card, where its first banner sits; the fee rides along', () => {
    expect(cardsOf([lunch, fee, top, out])).toEqual([
      { item: lunch },
      { move: { topup: top, out, fee } },
    ]);
  });

  it('without its bank side a top-up stays plain cards', () => {
    expect(cardsOf([top, fee])).toEqual([{ item: top }, { item: fee }]);
  });
});
