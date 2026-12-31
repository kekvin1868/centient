// The Inbox (payments waiting for your OK, from your phone, an import or a photo) and the apps it catches them from: what
// the API sends, how it loads and saves. Home reads the count, so this file stays small; turning a spreadsheet into
// payments is ./import.
import { effect, signal } from '@preact/signals-react';
import { queryOptions } from '@tanstack/react-query';
import { load, save } from '../lib/storage';
import { call, client, type Req, type Res } from './api';
import { queryClient } from './query';

type List = Res<typeof client.api.inbox.$get>;
/**
 * One payment waiting for review; `suggested` is a saved entry it looks like, `payouts` the projects already marked
 * PAID it looks like, `payable` = a running project could have paid it.
 */
export type InboxItem = List['items'][number];
export type InboxImport = List['imports'][number];
export type ImportRow = Req<typeof client.api.inbox.import.$post>['json']['rows'][number];
type Capture = Req<typeof client.api.inbox.capture.$post>['json'];
type AddBody = Req<(typeof client.api.inbox)[':id']['add']['$post']>['json'];
type Paid = Req<(typeof client.api.inbox)[':id']['paid']['$post']>['json']['payouts'];
type Patch = Req<(typeof client.api.inbox)[':id']['$patch']>['json'];
const one = client.api.inbox[':id'];
/** An app payments are caught from (its `app` as the server keeps it, see `appName`) and where they go. */
export type AutoLogApp = Res<typeof client.api.inbox.apps.$get>[number];

/**
 * The latest arrival this device's Inbox has shown (`seq`): anything above it is new.
 * ponytail: per device, so a payment looked at on the phone is still new on the laptop; keep it on the server if that
 * ever bothers anyone.
 */
export const inboxSeen = signal<number>(load('inboxSeen', 0));
effect(() => save('inboxSeen', inboxSeen.value));

export const inboxQueries = {
  all: () => ['inbox'] as const,
  list: () =>
    queryOptions({
      queryKey: [...inboxQueries.all(), 'list'],
      queryFn: () => call(client.api.inbox.$get()),
      staleTime: 0,
    }),
  /**
   * How many wait and the latest arrival, for Home's tray (the list itself loads when the Inbox opens). Never taken as
   * fresh: the phone adds payments on its own, right before the app is opened to look at them.
   */
  count: () =>
    queryOptions({
      queryKey: [...inboxQueries.all(), 'count'],
      queryFn: async () => {
        const count = await call(client.api.inbox.count.$get());
        // An undone import's numbers are given out again: what gets them next was not seen yet.
        inboxSeen.value = Math.min(inboxSeen.peek(), count.latest);
        return count;
      },
      staleTime: 0,
    }),
  /** The apps payments are caught from (Settings → Auto-log payments). */
  apps: () =>
    queryOptions({
      queryKey: [...inboxQueries.all(), 'apps'],
      queryFn: () => call(client.api.inbox.apps.$get()),
    }),
};

/** Something was saved since the list was loaded, or a minute went by (the phone adds payments on its own). */
export const inboxListIsOld = () =>
  queryClient
    .getQueryCache()
    .find({ queryKey: inboxQueries.list().queryKey })
    ?.isStaleByTime(60_000) ?? true;

export const inboxApi = {
  import: (rows: ImportRow[]) => call(client.api.inbox.import.$post({ json: { rows } })),
  /** The text read off a photo becomes a draft waiting for review (the same photo twice: `DUPLICATE`). */
  capture: (json: Capture) => call(client.api.inbox.capture.$post({ json })),
  /** Sets the category a payment will get, or the account a photo is for. */
  update: (id: string, json: Patch) => call(one.$patch({ param: { id }, json })),
  /** The payment becomes a new entry (`command`: the entry as corrected in the form); a balance check sets the balance. */
  add: (id: string, command?: AddBody['command']) =>
    call(one.add.$post({ param: { id }, json: { command } })),
  /**
   * "From a project": the payment is the payout of these projects, all in one save. The ticket is the first share's id,
   * made once per dialog, so a double tap or a lost answer saves once.
   */
  paid: (id: string, payouts: Paid) =>
    call(
      one.paid.$post(
        { param: { id }, json: { payouts } },
        { headers: { 'Idempotency-Key': `inbox-paid:${payouts[0].id}` } },
      ),
    ),
  /** The payment is what was suggested (an entry, or payouts already marked PAID); nothing new is saved. */
  link: (id: string) => call(one.link.$post({ param: { id } })),
  dismiss: (id: string) => call(one.dismiss.$post({ param: { id } })),
  /** A top-up's banners (bank out, e-wallet in, its fee) become one transfer and the fee. */
  move: (id: string) => call(one.move.$post({ param: { id } })),
  /** "No, 2 payments": the top-up's banners wait as cards of their own. */
  unpair: (id: string) => call(one.unpair.$post({ param: { id } })),
  /** Every waiting payment with nothing to ask (no match, no project that could have paid it) becomes an entry. */
  addAll: () => call(client.api.inbox['add-all'].$post({ json: {} })),
  /** Adds an app to the list, or changes where its payments go. */
  saveApp: (a: AutoLogApp) => call(client.api.inbox.apps.$put({ json: a })),
  removeApp: (app: string) => call(client.api.inbox.apps.remove.$post({ json: { app } })),
  undoImport: (id: string) => call(client.api.inbox.imports[':id'].$delete({ param: { id } })),
};

/** The two apps the server keeps by a code (its `BANNER_APPS`: it knows their exact sentences); the rest are as typed. */
const CODES: Record<string, string> = { MYBCA: 'myBCA', OVO: 'OVO' };
/** An app as people write it; '' = a notification that doesn't say which app it came from. */
export const appName = (app: string) => CODES[app] ?? (app || 'Phone');

/** Offered as one-tap answers when adding an app; any other can be typed. */
export const SUGGESTED_APPS = [
  'myBCA',
  'OVO',
  'GoPay',
  'DANA',
  'ShopeePay',
  "Livin'",
  'BRImo',
  'wondr',
  'SeaBank',
  'Jago',
  'blu',
  'BCA mobile',
];

/** The account an app most likely pays from: one with its name in it, or whose name it holds (myBCA → "BCA"). */
export function accountFor<T extends { name: string }>(app: string, accounts: T[]): T | undefined {
  const name = app.toLowerCase();
  return accounts.find(a => {
    const account = a.name.toLowerCase();
    return account.includes(name) || (account.length > 2 && name.includes(account));
  });
}
