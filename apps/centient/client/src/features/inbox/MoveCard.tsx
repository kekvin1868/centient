// A top-up caught from notifications: the bank's "You spent", the e-wallet's "Top up" and its fee arrive as
// banners that the server pairs. Shown as one card: Yes = one transfer (plus the fee), No = separate cards again.
import { dayLabel, formatMoney } from '../../lib/format';
import { catalog, me, nameOf } from '../../lib/state';
import { inboxApi, inboxQueries, type InboxItem } from '../../models/inbox';
import { persist } from '../../models/query';
import { Key } from '../../ui/Key';
import { Tag } from '../../ui/Tag';
import { Callout, CardShell } from './CardShell';

type Move = { topup: InboxItem; out: InboxItem; fee: InboxItem | null };

/**
 * The cards a list of waiting items shows, in its order: one per item, except that a complete top-up (its top-up
 * and its bank side both waiting) is one move card, placed where its first banner sits.
 */
export function cardsOf(items: InboxItem[]) {
  const cards: ({ item: InboxItem } | { move: Move })[] = [];
  const shown = new Set<string>();
  for (const item of items) {
    const move = item.pairId ? moveOf(item.pairId, items) : null;
    if (!move) cards.push({ item });
    else if (!shown.has(move.topup.id)) {
      shown.add(move.topup.id);
      cards.push({ move });
    }
  }
  return cards;
}

/** A top-up's banners as one move, or null while its bank side is not among them. */
function moveOf(pairId: string, items: InboxItem[]): Move | null {
  const members = items.filter(i => i.pairId === pairId);
  const topup = members.find(i => i.id === pairId);
  const out = topup && members.find(i => (i.amount ?? 0) < 0 && i.app !== topup.app);
  if (!topup || !out) return null;
  return { topup, out, fee: members.find(i => i !== topup && i !== out) ?? null };
}

export function MoveCard({ topup, out, fee, fresh }: Move & { fresh?: boolean }) {
  const cat = catalog.value;
  const from = nameOf(cat.accounts, out.accountId) || 'Bank';
  const to = nameOf(cat.accounts, topup.accountId) || 'E-wallet';
  const amount = formatMoney(topup.amount ?? 0, 'IDR');
  const ready = Boolean(out.accountId && topup.accountId);

  return (
    <CardShell
      fresh={fresh}
      tag={<Tag tone="miku">Top-up</Tag>}
      day={dayLabel(topup.date, me.value?.today ?? '')}
      name={`${from} → ${to}`}
      amount={amount}
      meta={['A move, not spending', fee && `fee ${formatMoney(Math.abs(fee.amount ?? 0), 'IDR')}`]}
      keys={[
        ready && (
          <Key
            key="yes"
            label="Yes, a move"
            main
            aria={`Yes, move ${amount} from ${from} to ${to}`}
            onClick={() => persist(() => inboxApi.move(topup.id))}
          />
        ),
        <Key
          key="no"
          label="No, separate"
          aria="No, these are separate payments"
          onClick={() => persist(() => inboxApi.unpair(topup.id), [inboxQueries.all()])}
        />,
      ].filter(Boolean)}
    >
      {!ready && (
        <Callout tag={<Tag tone="bad">Missing</Tag>}>
          An account for each app: pick them in Settings → Auto-log payments.
        </Callout>
      )}
    </CardShell>
  );
}
