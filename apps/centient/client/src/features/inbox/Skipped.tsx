// Settings → Auto-log payments, under iPhone: notifications that named a price but told of no payment (promos). The list
// empties itself every 3 hours into its History, which keeps a week. Add (list) and Restore (History, swipe left) both
// send one to the Inbox, for a payment in words Centient didn't know.
import autoAnimate from '@formkit/auto-animate';
import { ArrowUUpLeft } from '@phosphor-icons/react';
import { useCallback, useState } from 'react';
import { formatMoney } from '../../lib/format';
import { retroList } from '../../lib/motion';
import { appName } from '../../models/inbox';
import { nextClear, phoneApi, type Miss } from '../../models/phone';
import { persist } from '../../models/query';
import { InboxIcon } from '../../ui/InboxIcon';
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { SwipeRow } from '../../ui/SwipeRow';
import { showToast } from '../../ui/Toast';

const titleOf = (m: Miss) =>
  `${formatMoney(m.amount ?? 0, 'IDR')}${m.app ? ` · ${appName(m.app)}` : ''}`;
const wordsOf = (m: Miss) => m.text.replace(/\s+/g, ' ').trim();
const toInbox = async (m: Miss) => {
  if (await persist(() => phoneApi.addMiss(m.id))) showToast('In your Inbox');
};

export function Skipped({ misses, ago }: { misses: Miss[]; ago: (iso: string) => string }) {
  const [history, setHistory] = useState(false);
  if (!misses.length && !history) return null;
  const now = misses.filter(m => !m.cleared);
  const past = misses.filter(m => m.cleared);
  return (
    <>
      <Group
        label="Skipped"
        foot={`Promos and other non-payments. Cleared at ${nextClear(Date.now())}, then kept 7 days in History.`}
      >
        {now.map(m => (
          <Row
            key={m.id}
            title={titleOf(m)}
            sub={`${wordsOf(m)} · ${ago(m.caughtAt)}`}
            trail={<span className="text-primary">Add</span>}
            onClick={() => toInbox(m)}
          />
        ))}
        <Row
          title="History"
          trail={past.length ? String(past.length) : 'Empty'}
          chevron
          onClick={() => setHistory(true)}
        />
      </Group>
      <SkippedHistory open={history} items={past} ago={ago} onClose={() => setHistory(false)} />
    </>
  );
}

function SkippedHistory({
  open,
  items,
  ago,
  onClose,
}: {
  open: boolean;
  items: Miss[];
  ago: (iso: string) => string;
  onClose: () => void;
}) {
  const [swiped, setSwiped] = useState<string | null>(null);
  const list = useCallback((el: HTMLUListElement | null) => {
    if (el) autoAnimate(el, retroList);
  }, []);
  return (
    <Sheet open={open} onClose={onClose} title="Skipped, last 7 days">
      {items.length ? (
        <>
          <p className="px-4 pt-4 pb-3 text-[15px]">
            Was one a payment? Swipe it left to restore it to your Inbox.
          </p>
          <ul
            ref={list}
            aria-label="Skipped notifications"
            className="mx-4 mb-5 overflow-hidden rounded-sm border border-edge"
          >
            {items.map(m => (
              <SwipeRow
                key={m.id}
                title={titleOf(m)}
                sub={wordsOf(m)}
                trail={
                  <span className="shrink-0 pr-2 text-[14px] text-muted">{ago(m.caughtAt)}</span>
                }
                open={swiped === m.id}
                onSwipe={o => setSwiped(o ? m.id : null)}
                action={{
                  label: `Restore ${titleOf(m)}`,
                  icon: ArrowUUpLeft,
                  run: () => toInbox(m),
                }}
              />
            ))}
          </ul>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <InboxIcon state="empty" size={72} />
          <p className="text-[16px] font-bold">Nothing here</p>
          <p className="text-[15px] text-muted">Skipped notifications arrive every 3 hours.</p>
        </div>
      )}
    </Sheet>
  );
}
