// Auto-log payments, the phone side: Connect iPhone (a personal key for the "Send to Centient" Shortcut), whether the
// phone has been heard from, and the banners Centient didn't understand. The Shortcut itself runs on the phone.
import { queryOptions } from '@tanstack/react-query';
import { dayLabel } from '../lib/format';
import { call, client, type Res } from './api';

export type PhoneStatus = Res<typeof client.api.phone.$get>;
export type Banners = Res<typeof client.api.inbox.banners.$get>;
export type Miss = Banners['misses'][number];
/** What Connect iPhone hands out, this once. */
export type Connection = Res<typeof client.api.phone.connect.$post>;

export const phoneQueries = {
  all: () => ['phone'] as const,
  status: () =>
    queryOptions({
      queryKey: [...phoneQueries.all(), 'status'],
      queryFn: () => call(client.api.phone.$get()),
    }),
  /** The last payment caught and the "Not understood" list; refreshed with the Inbox. */
  banners: () =>
    queryOptions({
      queryKey: ['inbox', 'banners'],
      queryFn: () => call(client.api.inbox.banners.$get()),
    }),
};

export const phoneApi = {
  /** A new personal key (the one before stops working), with the gate key and the Shortcut's link. */
  connect: () => call(client.api.phone.connect.$post()),
  disconnect: () => call(client.api.phone.$delete()),
  /** A banner Centient didn't understand becomes an Inbox card. */
  addMiss: (id: string) => call(client.api.inbox.misses[':id'].add.$post({ param: { id } })),
};

/**
 * The gate key as the Shortcut's "Gate key" field takes it: Cloudflare's two parts (client id, secret) in one value,
 * joined by `|`, which neither part contains; the Shortcut splits it again.
 */
export const gateKey = (gate: NonNullable<Connection['gate']>) => `${gate.id}|${gate.secret}`;

/**
 * When something happened, as the Auto-log page says it: "just now", "5 min ago", "3 h ago", then the day and
 * time in Jakarta ("Yesterday 09:01", "Mon 1 Dec 09:01"). `today` = Jakarta's day (`me.today`).
 */
export function agoText(iso: string, now: number, today: string) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 6 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const at = new Date(iso);
  const day = at.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); // YYYY-MM-DD
  const time = at.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
  return `${dayLabel(day, today)} ${time}`;
}
