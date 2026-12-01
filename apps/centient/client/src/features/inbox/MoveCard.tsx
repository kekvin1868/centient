// A top-up caught from notifications: the bank's "You spent", the e-wallet's "Top up" and its fee arrive as
// banners that the server pairs. Shown as one card: Yes = one transfer (plus the fee), No = separate cards again.
import { dayLabel, formatMoney } from '../../lib/format';
import { catalog, me, nameOf } from '../../lib/state';
import { inboxApi, inboxQueries, type InboxItem } from '../../models/inbox';
import { persist } from '../../models/query';
import { WinButton } from '../../ui/WinButton';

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
    <li className="panel rounded-2xl bg-white px-3.5 py-3 dark:bg-raised">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-bold">
          Move {from} → {to}?
        </span>
        <span className="num shrink-0 font-extrabold">{amount}</span>
      </div>
      <p className="text-[13px] text-muted">
        {[
          dayLabel(topup.date, me.value?.today ?? ''),
          'a top-up, not spending',
          fee && `fee ${formatMoney(Math.abs(fee.amount ?? 0), 'IDR')}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {!ready && (
        <p className="mt-1 text-[13px]">
          Pick an account for each app in Settings → Auto-log payments first.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ready && (
          <WinButton
            label={`Yes, move ${amount} from ${from} to ${to}`}
            onClick={() => persist(() => inboxApi.move(topup.id))}
          >
            Yes, a move
          </WinButton>
        )}
        <WinButton
          label="No, these are separate payments"
          onClick={() => persist(() => inboxApi.unpair(topup.id), [inboxQueries.all()])}
        >
          No, separate payments
        </WinButton>
      </div>
    </li>
  );
}
