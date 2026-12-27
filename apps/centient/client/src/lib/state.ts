// App-wide state. Screens read these signals. The basics (me, catalog, qctx) are mirrored from the query cache by
// models/workspace (seedBasics on start, then whenever their queries refresh).
import type { QAContext } from '@centient/quickadd';
import { effect, signal } from '@preact/signals-react';
import type { Catalog, Me } from '../models/workspace';
import { load, save } from './storage';

export type { Catalog } from '../models/workspace';

export const me = signal<Me | null>(null);
export const catalog = signal<Catalog>({ accounts: [], envelopes: [], categories: [] });
export const qctx = signal<QAContext | null>(null);
/** Home's account filter (null = all accounts), remembered on this device. */
export const selectedAccount = signal<string | null>(load('account', null));
effect(() => save('account', selectedAccount.value));
/** The pocket each account last logged to (account id -> pocket id), remembered on this device. */
export const lastPockets = signal<Record<string, string | null>>(load('pockets', {}));
effect(() => save('pockets', lastPockets.value));
/** The pocket a new entry on this account starts on (null = Main): the last one used, unless it is gone or hidden. */
export const startPocket = (accountId: string | null | undefined): string | null => {
  const id = accountId ? lastPockets.value[accountId] : null;
  const e = id && catalog.value.envelopes.find(x => x.id === id);
  return e && !e.archived_at && e.account_id === accountId ? e.id : null;
};
export const setStartPocket = (accountId: string, pocket: string | null) =>
  (lastPockets.value = { ...lastPockets.value, [accountId]: pocket });
/** A card Money should open on, once (Home's REVIEW). */
export const moneyPick = signal<string | null>(null);
/** Entries deleted but still undoable: hidden from every list until the undo window ends. */
export const hiddenEntries = signal<ReadonlySet<string>>(new Set());

export const active = <T extends { archived_at: string | null }>(rows: T[]) =>
  rows.filter(r => !r.archived_at);
/** Accounts you pay from or into: everything except "Friends owe you" and projects (their own tab). */
export const everyday = () =>
  active(catalog.value.accounts).filter(a => a.kind !== 'IOU' && a.kind !== 'PROJECT');
/** A person on a split bill that is still waiting to be sent, with no tab on the server yet (models/waiting). */
export const isStandIn = (id: string | null | undefined) => Boolean(id?.startsWith('waiting:'));
/** A row's name; a stand-in tab's name is read from its id (`waiting:IDR:Andi`). */
export const nameOf = (rows: { id: string; name: string }[], id: string | null | undefined) =>
  rows.find(r => r.id === id)?.name ?? (isStandIn(id) ? id!.split(':').slice(2).join(':') : '');
