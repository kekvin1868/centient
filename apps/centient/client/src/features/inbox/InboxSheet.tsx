// The Inbox (a sheet): payments an import or a photo brought in, waiting for your OK. Review them one by one, or add
// every one that matches no saved entry at once. The latest imports are listed with Undo.
import autoAnimate from '@formkit/auto-animate';
import { useQuery } from '@tanstack/react-query';
import { Block, Button } from 'konsta/react';
import { useCallback, useState } from 'react';
import { retroList } from '../../lib/motion';
import { inboxApi, inboxQueries, type InboxImport, type InboxItem } from '../../models/inbox';
import { persist } from '../../models/query';
import { ConfirmSheet } from '../../ui/ConfirmSheet';
import { dateText } from '../../ui/Fields';
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { WinButton } from '../../ui/WinButton';
import { InboxCard } from './InboxCard';
import { cardsOf, MoveCard } from './MoveCard';

export function InboxSheet({
  open,
  onClose,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  /** Open a payment in the entry form (the screen composes that form). */
  onEdit: (item: InboxItem) => void;
}) {
  const { data } = useQuery({ ...inboxQueries.list(), enabled: open });
  const [undoing, setUndoing] = useState<InboxImport | null>(null);
  // Cards added, moved or dismissed collapse out like the entry list's rows; attached each time the sheet draws the list.
  const list = useCallback((el: HTMLUListElement | null) => {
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
        {data && (
          <>
            <Block>
              <p className="text-[15px]">
                {data.waiting
                  ? `${data.waiting} waiting for your OK${data.capped ? `, the oldest ${data.items.length} shown` : ''}. Nothing is saved until you add it.`
                  : 'Nothing is waiting. Payments you import or photograph land here first, so you can check them.'}
              </p>
              {data.addable > 0 && (
                <Button large rounded className="mt-3" onClick={addAll}>
                  {data.capped
                    ? 'Add all without a match'
                    : `Add all ${data.addable} without a match`}
                </Button>
              )}
            </Block>
            <ul ref={list} className="flex flex-col gap-2 px-4" aria-label="Waiting for review">
              {cardsOf(data.items).map(card =>
                'move' in card ? (
                  <MoveCard key={`move:${card.move.topup.id}`} {...card.move} />
                ) : (
                  <InboxCard key={`inbox:${card.item.id}`} item={card.item} onEdit={onEdit} />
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
