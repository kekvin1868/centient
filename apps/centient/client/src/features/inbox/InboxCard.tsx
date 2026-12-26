// One item waiting in the Inbox. A payment shows what it is, the category it will get and the saved entry it
// looks like (if any): Add (a new entry), Same one (it is that entry; nothing new), Edit (open it in the entry
// form first) or Dismiss. A photo that could not be read fully can only be edited. A payment with no account (an app
// Centient couldn't tell, a photo) asks for it on the card. A balance check (a photo of a "Saldo" screen) asks which
// account and sets that account's balance.
import { useRef, useState } from 'react';
import { dayLabel, formatMoney } from '../../lib/format';
import { titleCase } from '../../lib/labels';
import { active, catalog, everyday, me, nameOf } from '../../lib/state';
import { appName, inboxApi, inboxQueries, type InboxItem } from '../../models/inbox';
import { persist } from '../../models/query';
import { Key } from '../../ui/Key';
import { Tag } from '../../ui/Tag';
import { Callout, CardShell, PickRow } from './CardShell';

const select = 'min-w-0 flex-1 bg-transparent text-right font-semibold text-ink';

export function InboxCard({
  item,
  fresh,
  onEdit,
}: {
  item: InboxItem;
  fresh?: boolean;
  onEdit: (i: InboxItem) => void;
}) {
  const cat = catalog.value;
  const today = me.value?.today ?? '';
  const balance = item.kind === 'BALANCE';
  const out = (item.amount ?? -1) < 0;
  // A transfer in names no shop: its note ("From ****AEL") is its name then.
  const named = !balance && !item.merchant && Boolean(item.note);
  const name = balance ? 'Balance check' : (item.merchant ?? item.note ?? 'No name');
  const currency = cat.accounts.find(a => a.id === item.accountId)?.currency_code;
  // Stays on the card once answered, so a wrong pick can be changed.
  const [asksAccount] = useState(balance || (!item.accountId && item.amount !== null));
  const complete = item.amount !== null && item.accountId !== null;
  // Adding moves balances, budgets and lists, so everything refreshes; the rest only touches the Inbox.
  const inboxOnly = [inboxQueries.all()];
  const patch = (json: Parameters<typeof inboxApi.update>[1]) =>
    persist(() => inboxApi.update(item.id, json), inboxOnly);
  // The category picked shows at once and goes with Edit; Add waits for it to be saved. Without this the select
  // snapped back until the server answered, and Edit or Add right after a pick (a slow phone) lost it.
  const [picked, setPicked] = useState<string | null>();
  const categoryId = picked === undefined ? item.categoryId : picked;
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const add = async () => {
    await saving.current;
    return persist(() => inboxApi.add(item.id));
  };

  // The suggested twin makes "Same one" the likely answer; otherwise Add is.
  const keys = [
    item.suggested && (
      <Key
        key="same"
        label="Same one"
        main
        aria={`${name} is the entry already logged`}
        onClick={() => persist(() => inboxApi.link(item.id), inboxOnly)}
      />
    ),
    complete && (
      <Key
        key="add"
        label={balance ? 'Set balance' : item.suggested ? 'Add anyway' : 'Add'}
        main={!item.suggested}
        aria={`Add ${name}`}
        onClick={add}
      />
    ),
    !balance && (
      <Key
        key="edit"
        label="Edit"
        main={!complete && !item.suggested}
        aria={`Edit ${name}`}
        onClick={() => onEdit({ ...item, categoryId })}
      />
    ),
    <Key
      key="dismiss"
      label="Dismiss"
      aria={`Dismiss ${name}`}
      onClick={() => persist(() => inboxApi.dismiss(item.id), inboxOnly)}
    />,
  ].filter(Boolean);

  return (
    <CardShell
      fresh={fresh}
      tag={tagOf(item)}
      day={dayLabel(item.date, today)}
      name={name}
      amount={
        item.amount === null ? (
          <span className="text-[15px] text-muted">Amount not read</span>
        ) : (
          `${balance ? '' : out ? '−' : '+'}${formatMoney(Math.abs(item.amount), currency)}`
        )
      }
      gain={!balance && !out}
      meta={[
        !asksAccount && item.accountId && nameOf(cat.accounts, item.accountId),
        named ? null : item.note,
      ]}
      keys={keys}
    >
      {asksAccount && (
        <PickRow label="Account">
          <select
            className={select}
            aria-label={balance ? 'Account for this balance' : `Account for ${name}`}
            value={item.accountId ?? ''}
            onChange={e => e.target.value && patch({ accountId: e.target.value })}
          >
            <option value="">Choose</option>
            {everyday().map(a => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </PickRow>
      )}
      {!balance && item.amount !== null && (
        <PickRow label="Category">
          <select
            className={select}
            aria-label={`Category for ${name}`}
            value={categoryId ?? ''}
            onChange={e => {
              const id = e.target.value || null;
              setPicked(id);
              saving.current = patch({ categoryId: id });
            }}
          >
            <option value="">{out ? 'Other' : 'Other income'}</option>
            {active(cat.categories)
              .filter(c => c.kind === (out ? 'EXPENSE' : 'INCOME'))
              .map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </PickRow>
      )}
      {item.suggested && (
        <Callout tag={<Tag tone="warn">Match?</Tag>}>
          Looks like {titleCase(item.suggested.merchant) || 'an entry'} on{' '}
          {dayLabel(item.suggested.date, today)}, already logged.
        </Callout>
      )}
      {!balance && !complete && (
        <Callout tag={<Tag tone="bad">Missing</Tag>}>
          {item.amount === null
            ? 'The amount: tap Edit to fill it in.'
            : 'Pick the account it was paid from.'}
        </Callout>
      )}
    </CardShell>
  );
}

/** Where an item came from, as the tag on its card: the app whose notification it was, or a photo. */
function tagOf(item: InboxItem) {
  if (item.app !== null) return <Tag tone="miku">{appName(item.app)}</Tag>;
  if (item.kind === 'BALANCE') return <Tag tone="plain">Balance</Tag>;
  if (item.source === 'UPLOAD' || item.source === 'SCREENSHOT')
    return <Tag tone="plain">Photo</Tag>;
  if (item.source === 'CSV') return <Tag tone="plain">Import</Tag>;
  return null;
}
