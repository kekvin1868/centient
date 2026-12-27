// Every entry, filtered by type, account and dates, 50 at a time.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { everyday, selectedAccount } from '../../lib/state';
import { DateRow, PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { EntryList, type Entry } from './EntryList';
import { useEntries } from './useEntries';

const TYPE_FILTERS = [
  { value: '', label: 'All' },
  { value: 'EXPENSE', label: 'Spent' },
  { value: 'INCOME', label: 'Received' },
  { value: 'TRANSFER', label: 'Moved' },
];

export function AllActivity({
  open,
  onClose,
  onOpen,
}: {
  open: boolean;
  onClose: () => void;
  onOpen: (e: Entry) => void;
}) {
  const [type, setType] = useState('');
  const [account, setAccount] = useState<string | null>(selectedAccount.value);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { items, more, loadMore } = useEntries({ account, type, from, to }, 50, open);
  return (
    <Sheet open={open} onClose={onClose} title="All activity">
      <Segmented label="Show" value={type} onChange={setType} options={TYPE_FILTERS} />
      <Group>
        <PickerRow
          label="Account"
          value={account}
          placeholder="All accounts"
          options={everyday().map(a => ({ value: a.id, label: a.name }))}
          onChange={setAccount}
        />
        <DateRow label="From" value={from} onChange={setFrom} optional />
        <DateRow label="To" value={to} onChange={setTo} optional />
      </Group>
      <EntryList
        entries={items}
        account={account}
        onOpen={e => {
          onClose();
          onOpen(e);
        }}
        empty="Nothing matches."
      />
      {more && (
        <Block>
          <Button large rounded tonal onClick={loadMore}>
            Load more
          </Button>
        </Block>
      )}
    </Sheet>
  );
}
