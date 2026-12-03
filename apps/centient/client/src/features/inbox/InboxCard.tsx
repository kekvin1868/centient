// One item waiting in the Inbox. A payment shows what it is, the category it will get and the saved entry it
// looks like (if any): Add (a new entry), Same one (it is that entry; nothing new), Edit (open it in the entry
// form first) or Dismiss. A photo that could not be read fully can only be edited. A balance check (a photo of
// a "Saldo" screen) asks which account and sets that account's balance.
import { type ReactNode, useRef, useState } from 'react';
import { dayLabel, formatMoney } from '../../lib/format';
import { titleCase } from '../../lib/labels';
import { active, catalog, everyday, me, nameOf } from '../../lib/state';
import { inboxApi, inboxQueries, type InboxItem } from '../../models/inbox';
import { persist } from '../../models/query';
import { Key } from '../../ui/Key';
import { Tag } from '../../ui/Tag';

const select = 'min-w-0 flex-1 bg-transparent text-right font-semibold text-ink';
/** How each app whose notifications are caught is written (the server keeps MYBCA / OVO). */
export const APP_NAMES: Record<string, string> = { MYBCA: 'myBCA', OVO: 'OVO' };

export function InboxCard({ item, onEdit }: { item: InboxItem; onEdit: (i: InboxItem) => void }) {
  const cat = catalog.value;
  const today = me.value?.today ?? '';
  const balance = item.kind === 'BALANCE';
  const out = (item.amount ?? -1) < 0;
  // A transfer in names no shop: its note ("From ****AEL") is its name then.
  const named = !balance && !item.merchant && Boolean(item.note);
  const name = balance ? 'Balance check' : (item.merchant ?? item.note ?? 'No name');
  const currency = cat.accounts.find(a => a.id === item.accountId)?.currency_code;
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
      meta={[item.accountId && nameOf(cat.accounts, item.accountId), named ? null : item.note]}
      keys={keys}
    >
      {balance ? (
        <PickRow label="Account">
          <select
            className={select}
            aria-label="Account for this balance"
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
      ) : (
        item.amount !== null && (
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
        )
      )}
      {item.suggested && (
        <Callout tag={<Tag tone="warn">Match?</Tag>}>
          Looks like {titleCase(item.suggested.merchant) || 'an entry'} on{' '}
          {dayLabel(item.suggested.date, today)}, already logged.
        </Callout>
      )}
      {!balance && !complete && (
        <Callout tag={<Tag tone="bad">Missing</Tag>}>
          {item.amount === null ? 'The amount' : 'The account'}: tap Edit to fill it in.
        </Callout>
      )}
    </CardShell>
  );
}

/** Where an item came from, as the tag on its card: the app whose notification it was, or a photo. */
function tagOf(item: InboxItem) {
  if (item.app) return <Tag tone="miku">{APP_NAMES[item.app] ?? item.app}</Tag>;
  if (item.kind === 'BALANCE') return <Tag tone="plain">Balance</Tag>;
  if (item.source === 'UPLOAD' || item.source === 'SCREENSHOT')
    return <Tag tone="plain">Photo</Tag>;
  if (item.source === 'CSV') return <Tag tone="plain">Import</Tag>;
  return null;
}

/**
 * The look every Inbox card shares (a payment, a balance check, a top-up's move): where it came from and the day
 * on top, the name and the amount large, a short line under them, then what to fill in and the keys.
 */
export function CardShell({
  tag,
  day,
  name,
  amount,
  gain,
  meta,
  keys,
  children,
}: {
  tag: ReactNode;
  day: string;
  name: string;
  amount: ReactNode;
  gain?: boolean;
  meta: (string | null | undefined | false)[];
  keys: ReactNode[];
  children?: ReactNode;
}) {
  const line = meta.filter(Boolean).join(' · ');
  return (
    <li className="panel flex flex-col gap-2.5 rounded-2xl bg-white px-4 pb-4 pt-3.5 dark:bg-raised">
      <div className="flex items-center gap-2 text-[14px] text-muted">
        {tag}
        <span className="ml-auto">{day}</span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-[18px] font-bold leading-snug">{name}</span>
        <span className={`num shrink-0 text-[22px] font-extrabold ${gain ? 'text-gain' : ''}`}>
          {amount}
        </span>
      </div>
      {line && <p className="-mt-1.5 text-[15px] text-muted">{line}</p>}
      {children}
      <div className={`grid gap-2 ${keys.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {keys}
      </div>
    </li>
  );
}

function PickRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-3 rounded-sm border border-edge bg-raised px-3 py-2.5 text-[15px]">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Callout({ tag, children }: { tag: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[15px] leading-snug">
      <span className="mt-[1px]">{tag}</span>
      <span>{children}</span>
    </p>
  );
}
