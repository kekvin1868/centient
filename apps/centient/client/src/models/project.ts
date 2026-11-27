// Projects (slice-earnings): money in someone's project that pays a share each round. What the API sends, how it
// loads and saves, and the round maths shared with the Worker (src/domain/rounds.ts).
// Saves are direct, like a bill's Mark paid: each carries a ticket, so a double tap or a retry saves once; offline
// they fail at once ("No connection") instead of waiting in the outbox (which holds entries only).
// ponytail: queue them in the outbox when PAID offline turns out to matter.
import { queryOptions } from '@tanstack/react-query';
import { call, client, type Req, type Res } from './api';
import { everyday } from '../lib/state';
import { dayWords } from './dates';

export { bpOf, dueOf, expectedOf, payoutOf } from '../../../src/domain/rounds';

type List = Res<typeof client.api.projects.$get>;
export type Project = List['items'][number];
export type Round = Project['rounds'][number];
export type ProjectTotals = List['totals'][number];
export type NewProject = Req<typeof client.api.projects.$post>['json'];
type Paid = Req<(typeof client.api.projects)[':id']['paid']['$post']>['json'];
type Patch = Req<(typeof client.api.projects)[':id']['$patch']>['json'];
type History = Req<(typeof client.api.projects)[':id']['history']['$post']>['json'];
const one = client.api.projects[':id'];

export const projectQueries = {
  all: () => ['projects'] as const,
  list: () =>
    queryOptions({
      queryKey: [...projectQueries.all(), 'list'],
      queryFn: () => call(client.api.projects.$get()),
    }),
};

const ticket = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export const projectApi = {
  /** `json.id` is made here, so a retry of the same create is one project. */
  create: (json: NewProject & { id: string }) =>
    call(client.api.projects.$post({ json }, ticket(`project:${json.id}`))),
  update: (id: string, json: Patch) => call(one.$patch({ param: { id }, json })),
  /**
   * PAID. The ticket is the share entry's id, made once per PAID sheet: a double tap or a retry is one payout, and
   * paying the round again after Take back (a new sheet, a new id) is a new save, not a reused ticket.
   */
  paid: (id: string, json: Paid & { id: string }) =>
    call(one.paid.$post({ param: { id }, json }, ticket(`project-paid:${json.id}`))),
  unpaid: (id: string) => call(one.paid.$delete({ param: { id } })),
  withdraw: (id: string, amount: number) =>
    call(one.withdraw.$put({ param: { id }, json: { amount } })),
  cancelWithdraw: (id: string) => call(one.withdraw.$delete({ param: { id } })),
  /** `key` is made once per sheet, so a double tap adds one round. */
  addHistory: (id: string, json: History, key: string) =>
    call(one.history.$post({ param: { id }, json }, ticket(`project-history:${key}`))),
  removeHistory: (id: string, roundId: string) =>
    call(one.history[':roundId'].$delete({ param: { id, roundId } })),
};

/** Where a project's money comes from and its shares go: your own accounts, not a card or a tab. */
export const payAccounts = (currency?: string) =>
  everyday().filter(
    a =>
      a.kind !== 'CREDIT_CARD' &&
      a.kind !== 'PAYLATER' &&
      (!currency || a.currency_code === currency),
  );

/** A day as the cards print it: "3 DEC". */
export const dayShort = (d: string) =>
  dayWords(d, { day: 'numeric', month: 'short' }).toUpperCase();

/** The words for a round's state on its card chip: "DAY 9/14 · 3 DEC", "2 DAYS LATE". */
export function roundChip(p: Project) {
  const r = p.current;
  if (!r) return { text: `CLOSED ${dayShort(p.closedOn ?? p.startedOn)}`, tone: 'due' as const };
  if (r.lateDays > 0)
    return { text: `${r.lateDays} DAY${r.lateDays > 1 ? 'S' : ''} LATE`, tone: 'late' as const };
  return {
    text: `DAY ${r.day}/${p.roundDays} · ${dayShort(r.dueOn)}`,
    tone: r.day >= p.roundDays - 2 ? ('soon' as const) : ('due' as const),
  };
}

/** Open projects first (late first, then by due day), closed ones after. */
export function sortProjects(items: Project[]) {
  const open = items.filter(p => p.current);
  open.sort(
    (a, b) =>
      b.current!.lateDays - a.current!.lateDays || a.current!.dueOn.localeCompare(b.current!.dueOn),
  );
  return { open, closed: items.filter(p => !p.current) };
}
