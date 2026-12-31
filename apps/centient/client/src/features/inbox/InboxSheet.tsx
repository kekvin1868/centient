// The Inbox (a sheet): payments your phone, an import or a photo brought in, waiting for your OK. Review them one by one,
// or add every one with nothing to check (no match, not from a project) at once. Those that arrived since it was last
// opened are marked New. The latest imports are listed with Undo.
import autoAnimate from '@formkit/auto-animate';
import { useQuery } from '@tanstack/react-query';
import { Block, Button } from 'konsta/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { retroList } from '../../lib/motion';
import {
  inboxApi,
  inboxListIsOld,
  inboxQueries,
  inboxSeen,
  type InboxImport,
  type InboxItem,
} from '../../models/inbox';
import { persist } from '../../models/query';
import { ConfirmSheet } from '../../ui/ConfirmSheet';
import { dateText } from '../../ui/Fields';
import { InboxIcon } from '../../ui/InboxIcon';
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { WinButton } from '../../ui/WinButton';
import { InboxCard } from './InboxCard';
import { cardsOf, MoveCard } from './MoveCard';

/** How long an old list waits for its refresh (ms): on a very weak signal it can take long to fail. */
const LONGEST_WAIT = 4000;

export function InboxSheet({
  open,
  onClose,
  onEdit,
  onProject,
}: {
  open: boolean;
  onClose: () => void;
  /** Open a payment in the entry form (the screen composes that form). */
  onEdit: (item: InboxItem) => void;
  /** The payment came from a project: the screen composes the projects to tick. */
  onProject: (item: InboxItem) => void;
}) {
  const {
    data: list,
    isFetching,
    failureCount,
  } = useQuery({ ...inboxQueries.list(), enabled: open });
  const [undoing, setUndoing] = useState<InboxImport | null>(null);
  // What was seen before this opening: the cards above it are new for as long as the sheet is open. Showing them is what
  // marks them seen (Home's tray calms down).
  const before = useRef(0);
  const wasOpen = useRef(false);
  // An old list waits for its refresh: a payout marked PAID since then puts "Same one" where "Normal income" was, right
  // under the finger. With no signal, when the refresh fails or takes too long, the old list is still shown.
  const checking = useRef(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setSlow(true), LONGEST_WAIT);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [open]);
  if (open && !wasOpen.current) {
    before.current = inboxSeen.peek();
    checking.current = inboxListIsOld();
  }
  wasOpen.current = open;
  if (!isFetching || failureCount || slow) checking.current = false;
  const data = checking.current ? undefined : list;
  useEffect(() => {
    if (open && data) inboxSeen.value = Math.max(inboxSeen.peek(), data.newest);
  }, [open, data?.newest]);
  const isNew = (i: InboxItem) => i.seq > before.current;
  // Cards added, moved or dismissed collapse out like the entry list's rows; attached each time the sheet draws the list.
  const cards = useCallback((el: HTMLUListElement | null) => {
    if (el) autoAnimate(el, retroList);
  }, []);
  const addAll = async () => {
    if (await persist(() => inboxApi.addAll())) showToast('Added');
  };
  const undo = async (i: InboxImport) => {
    setUndoing(null);
    if (await persist(() => inboxApi.undoImport(i.id))) showToast('Import undone');
  };

  return (
    <>
      <Sheet open={open && !undoing} onClose={onClose} title="Inbox">
        {!data && isFetching && <p className="px-4 py-6 text-muted">Loading…</p>}
        {data && (
          <>
            <Block>
              {data.waiting ? (
                <p className="text-[15px]">
                  {`${data.waiting} waiting for your OK${data.capped ? `, the oldest ${data.items.length} shown` : ''}. Nothing is saved until you add it.`}
                </p>
              ) : (
                <div className="flex flex-col items-center gap-1.5 py-4 text-center">
                  <InboxIcon state="empty" size={72} />
                  <p className="text-[16px] font-bold">Nothing is waiting.</p>
                  <p className="text-[15px] text-muted">New payments land here for your OK.</p>
                </div>
              )}
              {data.addable > 0 && (
                <Button large rounded className="mt-3" onClick={addAll}>
                  {data.capped
                    ? 'Add all with nothing to check'
                    : `Add ${data.addable === 1 ? 'the 1' : `all ${data.addable}`} with nothing to check`}
                </Button>
              )}
            </Block>
            <ul ref={cards} className="flex flex-col gap-2 px-4" aria-label="Waiting for review">
              {cardsOf(data.items).map(card =>
                'move' in card ? (
                  <MoveCard
                    key={`move:${card.move.topup.id}`}
                    {...card.move}
                    fresh={isNew(card.move.topup) || isNew(card.move.out)}
                  />
                ) : (
                  <InboxCard
                    key={`inbox:${card.item.id}`}
                    item={card.item}
                    fresh={isNew(card.item)}
                    onEdit={onEdit}
                    onProject={onProject}
                  />
                ),
              )}
            </ul>
            {data.imports.length > 0 && (
              <Group
                label="Imports"
                foot="Undo takes back an import: its rows here and the entries it added."
              >
                {data.imports.map(i => (
                  <Row
                    key={`import:${i.id}`}
                    title={dateText(i.created_at.slice(0, 10))}
                    sub={`${i.rows} rows · ${i.added} added · ${i.review} waiting`}
                    trail={
                      <WinButton label="Undo this import" onClick={() => setUndoing(i)}>
                        Undo
                      </WinButton>
                    }
                  />
                ))}
              </Group>
            )}
          </>
        )}
      </Sheet>
      <ConfirmSheet
        open={Boolean(undoing)}
        message={
          undoing?.added
            ? `Undo this import? The ${undoing.added} entr${undoing.added === 1 ? 'y' : 'ies'} it added will be deleted.`
            : 'Undo this import? It added no entries yet.'
        }
        confirmLabel="Undo import"
        onCancel={() => setUndoing(null)}
        onConfirm={() => undoing && undo(undoing)}
      />
    </>
  );
}
