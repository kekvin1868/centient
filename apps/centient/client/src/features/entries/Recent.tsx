// Home's recent activity for the selected account: the last few entries, the rest behind See all.
import { Block, Button } from 'konsta/react';
import { catalog, selectedAccount } from '../../lib/state';
import { EntryList, type Entry } from './EntryList';
import { useEntries } from './useEntries';

const SHOWN = 7;

export function Recent({ onOpen, onSeeAll }: { onOpen: (e: Entry) => void; onSeeAll: () => void }) {
  const { items, more, loaded } = useEntries({ account: selectedAccount.value }, 20);
  if (!loaded) return null;
  // Entries still waiting to be sent always show, on top of the last few.
  const shown = items.filter((e, i) => i < SHOWN || e.waiting);
  return (
    <>
      <EntryList
        entries={shown}
        account={selectedAccount.value}
        keepPaybacks={catalog.value.accounts.some(
          a => a.id === selectedAccount.value && a.kind === 'IOU',
        )}
        onOpen={onOpen}
        empty="Nothing logged yet. Type above, for example: kopi 25rb gopay"
      />
      {(more || items.length > shown.length) && (
        <Block>
          <Button large rounded tonal onClick={onSeeAll}>
            See all
          </Button>
        </Block>
      )}
    </>
  );
}
