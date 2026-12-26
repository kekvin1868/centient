// Hidden accounts, pockets and categories, behind a toggle, each with Show to bring it back. A hidden pocket can
// also be deleted for good: swipe its row left (or focus the bin), confirm, and what was in it moves to its
// account's Main pocket (server: pockets.remove).
import { Trash } from '@phosphor-icons/react';
import { Button, ListItem } from 'konsta/react';
import { useState } from 'react';
import { catalog } from '../../lib/state';
import { patchRow } from '../../models/api';
import { pocketApi } from '../../models/pocket';
import { persist } from '../../models/query';
import { ConfirmSheet } from '../../ui/ConfirmSheet';
import { Group, Row } from '../../ui/List';
import { SwipeRow } from '../../ui/SwipeRow';

type Table = 'accounts' | 'envelopes' | 'categories';
/** `account`: a pocket's account name (only a pocket can be deleted, so only it carries one). */
type Hidden = { table: Table; what: string; row: { id: string; name: string }; account?: string };

export function HiddenItems() {
  const [open, setOpen] = useState(false);
  const [swiped, setSwiped] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<{ id: string; name: string; account: string } | null>(null);
  const cat = catalog.value;
  const accountName = (id: string) => cat.accounts.find(a => a.id === id)?.name ?? 'its account';
  const rows: Hidden[] = [
    ...cat.accounts
      .filter(a => a.archived_at)
      .map(row => ({ table: 'accounts' as const, what: 'Account', row })),
    ...cat.envelopes
      .filter(e => e.archived_at)
      .map(row => {
        const account = accountName(row.account_id);
        return { table: 'envelopes' as const, what: `Pocket · ${account}`, row, account };
      }),
    ...cat.categories
      .filter(c => c.archived_at)
      .map(row => ({ table: 'categories' as const, what: 'Category', row })),
  ];
  if (!rows.length) return null;
  return (
    <Group label="Hidden" foot={open ? 'Swipe a pocket left to delete it.' : undefined}>
      <ListItem
        link
        linkComponent="button"
        chevron={false}
        linkProps={{ type: 'button', onClick: () => setOpen(!open), 'aria-expanded': open }}
        title={
          <span className="text-primary">
            {open
              ? 'Hide the list'
              : `Show ${rows.length} hidden item${rows.length === 1 ? '' : 's'}`}
          </span>
        }
      />
      {open &&
        rows.map(({ table, what, row, account }) =>
          account ? (
            <SwipeRow
              key={row.id}
              title={row.name}
              sub={what}
              trail={<ShowButton table={table} id={row.id} />}
              open={swiped === row.id}
              onSwipe={o => setSwiped(o ? row.id : null)}
              action={{
                label: `Delete ${row.name}`,
                icon: Trash,
                danger: true,
                run: () => setDoomed({ id: row.id, name: row.name, account }),
              }}
            />
          ) : (
            <Row
              key={row.id}
              title={row.name}
              sub={what}
              trail={<ShowButton table={table} id={row.id} />}
            />
          ),
        )}
      <ConfirmSheet
        open={Boolean(doomed)}
        message={
          doomed
            ? `Delete ${doomed.name} for good? Everything in it moves to ${doomed.account}'s Main pocket.`
            : ''
        }
        confirmLabel="DELETE"
        onConfirm={() => {
          if (doomed) void persist(() => pocketApi.remove(doomed.id));
          setDoomed(null);
          setSwiped(null);
        }}
        onCancel={() => {
          setDoomed(null);
          setSwiped(null);
        }}
      />
    </Group>
  );
}

function ShowButton({ table, id }: { table: Table; id: string }) {
  return (
    <Button
      clear
      inline
      small
      onClick={() => persist(() => patchRow(table, id, { archived: false }))}
    >
      Show
    </Button>
  );
}
