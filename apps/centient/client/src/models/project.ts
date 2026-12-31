// Projects (slice-earnings): money in someone's project that pays a share each round. What the API sends, how it
// loads and saves, and the round maths shared with the Worker (src/domain/rounds.ts).
// Saves are direct, like a bill's Mark paid: each carries a ticket, so a double tap or a retry saves once; offline
// they fail at once ("No connection") instead of waiting in the outbox (which holds entries only).
// ponytail: queue them in the outbox when PAID offline turns out to matter.
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call, client, type Req, type Res } from './api';
import { everyday } from '../lib/state';
import { daysBetween, jakartaToday, monthDay } from './dates';

import {
  bpOf,
  dayOf,
  dueOf,
  expectedOf,
  lateDays,
  nextProjectName,
  nextStart,
  payoutOf,
  projectTotals,
} from '../../../src/domain/rounds';
import { outbox, outboxItems, type OutboxItem, type ProjectOp } from './outbox';

export { bpOf, dueOf, expectedOf, nextProjectName, nextStart, payoutOf };

type List = Res<typeof client.api.projects.$get>;
export type Project = List['items'][number];
export type Round = Project['rounds'][number];
export type ProjectTotals = List['totals'][number];
export type NewProject = Req<typeof client.api.projects.$post>['json'];
export type Paid = Req<(typeof client.api.projects)[':id']['paid']['$post']>['json'];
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
  /** Straight to the server, for the first run (the Projects tab queues it: projectQueue). A repeated id adds one. */
  create: (json: NewProject & { id: string }) => call(client.api.projects.$post({ json })),
  update: (id: string, json: Patch) => call(one.$patch({ param: { id }, json })),
  /** Takes the last payout back. Direct (online only), like editing terms and past rounds. */
  unpaid: (id: string) => call(one.paid.$delete({ param: { id } })),
  /** Deletes it; what it still holds moves to `toAccountId` (null = nowhere). A retry deletes and pays once. */
  remove: (id: string, toAccountId: string | null) =>
    call(one.$delete({ param: { id }, json: { toAccountId } }, ticket(`project-delete:${id}`))),
  /** `key` is made once per sheet, so a double tap adds one round. */
  addHistory: (id: string, json: History, key: string) =>
    call(one.history.$post({ param: { id }, json }, ticket(`project-history:${key}`))),
  removeHistory: (id: string, roundId: string) =>
    call(one.history[':roundId'].$delete({ param: { id, roundId } })),
};

const plus = (moves: Record<string, number>, id: string, amount: number) => {
  if (amount) moves[id] = (moves[id] ?? 0) + amount;
  return moves;
};

/**
 * New project, PAID and Withdraw wait on the phone and are sent in order (follow-up F2): they show at once, with
 * signal or not, and a refusal later lands under Not sent. Each carries the money it moves for the balances.
 */
export const projectQueue = {
  create(json: NewProject & { id: string; fromAccountId: string | null }, currency: string) {
    outbox.project({
      kind: 'create',
      label: `New project ${json.name}`,
      currency,
      json,
      moves: json.fromAccountId
        ? plus(plus({}, json.fromAccountId, -json.amount), json.id, json.amount)
        : plus({}, json.id, json.amount),
    });
  },
  /** `out` is the sheet's own payout (payoutOf), so what is queued is what the three boxes showed. */
  paid(
    p: Project,
    json: Paid & { id: string; paysIntoId: string; topUp: Paid['topUp'] | null },
    out: ReturnType<typeof payoutOf>,
  ) {
    const moves = plus({}, json.paysIntoId, json.share + out.back);
    plus(moves, p.id, out.topUp - out.back);
    if (json.topUp) plus(moves, json.topUp.fromAccountId, -out.topUp);
    outbox.project({
      kind: 'paid',
      label: `${p.name} · PAID`,
      projectId: p.id,
      json: { ...json, topUp: json.topUp ?? null },
      moves,
    });
  },
  withdraw(p: Project, amount: number) {
    outbox.project({
      kind: 'withdraw',
      label: `${p.name} · Withdraw`,
      projectId: p.id,
      amount,
      moves: {},
    });
  },
  cancelWithdraw(p: Project) {
    outbox.project({
      kind: 'cancelWithdraw',
      label: `${p.name} · Cancel withdraw`,
      projectId: p.id,
      moves: {},
    });
  },
};

/** Where a project's money comes from and its shares go: your own accounts, not a card or a tab. */
export const payAccounts = (currency?: string) =>
  everyday().filter(
    a =>
      a.kind !== 'CREDIT_CARD' &&
      a.kind !== 'PAYLATER' &&
      (!currency || a.currency_code === currency),
  );

/**
 * Where a project's next payout goes: the account its money arrived in, if known, or the one it pays into. A hidden
 * account can't be paid into: then the next of these, or your first account.
 */
export const paysInto = (
  p: Pick<Project, 'currency' | 'paysIntoId'>,
  arrivedIn: string | null = null,
) => {
  const accounts = payAccounts(p.currency);
  const shown = (id: string | null) => accounts.find(a => a.id === id);
  return (shown(arrivedIn) ?? shown(p.paysIntoId) ?? accounts[0])?.id ?? p.paysIntoId;
};

/** A day as the cards print it: "3 DEC". */
export const dayShort = (d: string) => monthDay(d).toUpperCase();

/** A payout on `on` comes before the round is due. */
export const isEarly = (r: { dueOn: string }, on = jakartaToday()) => on < r.dueOn;

/** How a payout on `on` stands against the round's due day, as its tag says it. */
export function payoutTag(r: { dueOn: string }, on: string) {
  const early = daysBetween(on, r.dueOn);
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
  if (early > 0) return { text: `${days(early)} early`, tone: 'plain' as const };
  if (early < 0) return { text: `${days(-early)} late`, tone: 'warn' as const };
  return { text: 'On time', tone: 'ok' as const };
}

/** The words for a round's state on its tag: "5 DAYS LEFT", "DUE TODAY", "2 DAYS LATE". */
export function roundChip(p: Project, today = jakartaToday()) {
  const r = p.current;
  const days = (n: number) => `${n} DAY${n === 1 ? '' : 'S'}`;
  if (!r) return { text: `CLOSED ${dayShort(p.closedOn ?? p.startedOn)}`, tone: 'plain' as const };
  if (r.lateDays > 0) return { text: `${days(r.lateDays)} LATE`, tone: 'warn' as const };
  const left = daysBetween(today, r.dueOn);
  return {
    text: left > 0 ? `${days(left)} LEFT` : 'DUE TODAY',
    tone: left <= 2 ? ('miku' as const) : ('plain' as const),
  };
}

/**
 * A project's colour class by its place in the whole list, oldest first (styles.css `proj-*`).
 * ponytail: deleting one moves the colours after it up; save a colour per project if that ever confuses.
 */
export const lookAt = (place: number) => `proj-${Math.max(0, place) % 5}`;

/** Open projects first (late first, then by due day), closed ones after. */
export function sortProjects<P extends Project>(items: P[]) {
  const open = items.filter(p => p.current);
  open.sort(
    (a, b) =>
      b.current!.lateDays - a.current!.lateDays || a.current!.dueOn.localeCompare(b.current!.dueOn),
  );
  return { open, closed: items.filter(p => !p.current) };
}

/**
 * The projects money that came in on a day could be from: running, in that currency, their round already started.
 * Each with its colour (`lookAt`), in the order of the Projects tab.
 */
export function runningOn(items: ShownProject[], currency: string, on: string) {
  const { open } = sortProjects(items);
  return open
    .filter(p => p.currency === currency && p.current!.startsOn <= on)
    .map(p => ({ p, look: lookAt(items.indexOf(p)) }));
}

/** The average days in a month: 365 / 12. */
const MONTH_DAYS = 365 / 12;

/**
 * What the running projects pay in an average month: each one's next full round share, spread over its days. Money
 * asked back is left out (it leaves at the end of this round), and so is a FIXED project (it pays once, so it has no
 * monthly pace). Rounded to four digits: it is an estimate.
 */
export const monthlyOf = (items: Project[]) =>
  Number(
    items
      .filter(p => p.current && p.mode === 'RECURRING')
      .reduce((sum, p) => {
        const stays = Math.max(p.current!.principal - (p.current!.withdrawal?.amount ?? 0), 0);
        return sum + (expectedOf(stays, bpOf(p.ratePct)) * MONTH_DAYS) / p.roundDays;
      }, 0)
      .toPrecision(4),
  );

/** A project as the screens show it: `waiting` while a change of it is still on the phone (its card shows ⏳). */
export type ShownProject = Project & {
  waiting?: boolean;
  /** Made on this phone and not on the server yet: what needs the server (edit, past rounds, take back) waits. */
  local?: boolean;
};
type Shown = { today: string; items: ShownProject[]; totals: ProjectTotals[] };

/** A round as the list sends it, made on the phone for a change the server has not seen yet. */
function roundOn(p: ShownProject, no: number, startsOn: string, principal: number, today: string) {
  const dueOn = dueOf(startsOn, p.roundDays);
  return {
    no,
    id: `waiting:${p.id}:${no}`,
    startsOn,
    dueOn,
    principal,
    expected: expectedOf(principal, bpOf(p.ratePct)),
    paidOn: null,
    share: null,
    history: false,
    withdrawn: null,
    day: dayOf(startsOn, p.roundDays, today),
    lateDays: lateDays(dueOn, today),
    withdrawal: null,
  };
}

/** One waiting change on top of the list, as the server will make it (same round maths: src/domain/rounds.ts). */
function apply(items: ShownProject[], op: ProjectOp, today: string): ShownProject[] {
  if (op.kind === 'create') {
    const j = op.json;
    const p: ShownProject = {
      id: j.id,
      name: j.name,
      currency: op.currency,
      balance: j.amount,
      ratePct: j.ratePct,
      roundDays: j.roundDays,
      mode: j.mode,
      paysIntoId: j.paysIntoId,
      fromId: j.fromAccountId,
      startedOn: j.startedOn,
      closedOn: null,
      earned: 0,
      earnedMonth: 0,
      current: null,
      rounds: [],
      waiting: true,
      local: true,
    };
    const first = roundOn(p, 1, j.startedOn, j.amount, today);
    return [...items, { ...p, current: first, rounds: [first] }];
  }
  return items.map(p => {
    if (p.id !== op.projectId || !p.current) return p;
    const r = p.current;
    if (op.kind === 'withdraw')
      return {
        ...p,
        waiting: true,
        current: { ...r, withdrawal: { amount: op.amount, requestedOn: today } },
      };
    if (op.kind === 'cancelWithdraw')
      return { ...p, waiting: true, current: { ...r, withdrawal: null } };
    const j = op.json;
    const out = payoutOf({
      principal: r.principal,
      rateBp: bpOf(p.ratePct),
      mode: j.allBack ? 'FIXED' : p.mode,
      share: j.share,
      withdraw: r.withdrawal?.amount,
      topUp: j.topUp?.amount,
    });
    const paid = {
      ...r,
      paidOn: j.paidOn,
      share: j.share,
      withdrawn: r.withdrawal?.amount ?? null,
    };
    const next = out.closes
      ? null
      : roundOn(p, r.no + 1, nextStart(j.paidOn, r.dueOn), out.next, today);
    const month = today.slice(0, 7);
    return {
      ...p,
      waiting: true,
      balance: p.balance - out.back + out.topUp,
      closedOn: out.closes ? j.paidOn : null,
      earned: p.earned + j.share,
      earnedMonth: p.earnedMonth + (j.paidOn.startsWith(month) ? j.share : 0),
      current: next,
      rounds: [...(next ? [next] : []), paid, ...p.rounds.filter(x => x.id !== r.id)],
    };
  });
}

/**
 * The list with the phone's waiting project changes laid on top, in the order they were made (a refused one is
 * left out: it sits under Not sent). Totals are worked out again from the cards.
 */
export function withWaitingProjects(data: List, outbox: OutboxItem[], fetchedAt: number): Shown {
  // A sent change counts until data fetched after it holds it (as entries do: models/useWaiting).
  const ops = outbox.filter(
    i =>
      i.op === 'project' &&
      i.state !== 'refused' &&
      i.state !== 'clash' &&
      !(i.sentAt && i.sentAt <= fetchedAt),
  );
  if (!ops.length) return data;
  let items: ShownProject[] = data.items;
  for (const i of ops) items = apply(items, i.project!, data.today);
  // A list saved on the phone before `gone` existed has none.
  return { ...data, items, totals: projectTotals(items, data.gone ?? []) };
}

/** The projects every screen shows: the server's list with the phone's waiting changes on top. */
export function useProjects() {
  const q = useQuery(projectQueries.list());
  const items = outboxItems.value;
  const data = useMemo(
    () => q.data && withWaitingProjects(q.data, items, q.dataUpdatedAt),
    [q.data, items, q.dataUpdatedAt],
  );
  return { ...q, data };
}
