// A top-up caught from notifications: the bank's "You spent", the e-wallet's "Top up" and its fee arrive as
// banners that the server pairs. Shown as one card: Yes = one transfer (plus the fee), No = separate cards again.
import { dayLabel, formatMoney } from '../../lib/format';
import { catalog, me, nameOf } from '../../lib/state';
import { inboxApi, inboxQueries, type InboxItem } from '../../models/inbox';
import { persist } from '../../models/query';
import { Key } from '../../ui/Key';
import { Tag } from '../../ui/Tag';
import { Callout, CardShell } from './InboxCard';

/** The cards a list of waiting items shows: a complete top-up pair (bank side + top-up) is one move. */
export function movesOf(items: InboxItem[]) {
  const moves = new Map<string, { topup: InboxItem; out: InboxItem; fee: InboxItem | null }>();
  for (const topup of items.filter(i => i.pairId === i.id)) {
    const members = items.filter(i => i.pairId === topup.id && i.id !== topup.id);
    const out = members.find(i => (i.amount ?? 0) < 0 && i.app !== topup.app);
    if (out)
      moves.set(topup.id, {
        topup,
        out,
        fee: members.find(i => i !== out && i.app === topup.app) ?? null,
      });
  }
  return moves;
}

export function MoveCard({
  topup,
  out,
  fee,
}: {
  topup: InboxItem;
  out: InboxItem;
  fee: InboxItem | null;
}) {
  const cat = catalog.value;
  const from = nameOf(cat.accounts, out.accountId) || 'Bank';
  const to = nameOf(cat.accounts, topup.accountId) || 'E-wallet';
  const amount = formatMoney(topup.amount ?? 0, 'IDR');
  const ready = Boolean(out.accountId && topup.accountId);

  return (
    <CardShell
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
