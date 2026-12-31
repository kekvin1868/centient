// Projects (slice-earnings): the maths of a round. Pure, shared with the web app. A round starts on a day, is due
// `roundDays` later, and expects `rate` of the money in it. A payout (on any day, early or late) ends it; a
// recurring project's next round starts on the payout day when that is early, on the due day when the money comes late.
import { addDays } from './cycle';
import { daysBetween } from './forecast';

/** "4" or "3.75" percent → basis points (400, 375). */
export const bpOf = (pct: number) => Math.round(pct * 100);

/** The share a round expects: money in it × rate, rounded to the currency's minor unit. */
export const expectedOf = (principal: number, rateBp: number) =>
  Math.round((principal * rateBp) / 10_000);

/**
 * Totals per currency: money in the open projects, and what every project ever paid. `gone` = the shares of deleted
 * projects, past rounds included: that money was earned, so deleting a project doesn't take it off the total.
 */
export function projectTotals(
  items: {
    currency: string;
    balance: number;
    closedOn: string | null;
    earned: number;
    earnedMonth: number;
  }[],
  gone: { currency: string; earned: number; earnedMonth: number }[],
) {
  const totals = new Map<
    string,
    { currency: string; out: number; earned: number; earnedMonth: number }
  >();
  const add = (currency: string, out: number, earned: number, earnedMonth: number) => {
    const t = totals.get(currency) ?? { currency, out: 0, earned: 0, earnedMonth: 0 };
    totals.set(currency, {
      currency,
      out: t.out + out,
      earned: t.earned + earned,
      earnedMonth: t.earnedMonth + earnedMonth,
    });
  };
  for (const p of items) add(p.currency, p.closedOn ? 0 : p.balance, p.earned, p.earnedMonth);
  for (const g of gone) add(g.currency, 0, g.earned, g.earnedMonth);
  return [...totals.values()];
}

/** The day a round starting on `startsOn` is due. */
export const dueOf = (startsOn: string, roundDays: number) => addDays(startsOn, roundDays);

/**
 * The day the next round starts. Paid early: that day. On time or late: the due day, so money that arrives late never
 * moves the project's dates.
 */
export const nextStart = (paidOn: string, dueOn: string) => (paidOn < dueOn ? paidOn : dueOn);

/** Which day of the round `today` is (1 = the start day), capped at the round's length. */
export const dayOf = (startsOn: string, roundDays: number, today: string) =>
  Math.min(Math.max(daysBetween(startsOn, today) + 1, 1), roundDays);

/** Days past the due day with no payout logged (0 until then). */
export const lateDays = (due: string, today: string) => Math.max(daysBetween(due, today), 0);

/**
 * What a payout does, in one place for the server (writes) and the PAID sheet (its three boxes).
 * `withdraw` = money asked back this round (all of it = the project closes); `topUp` = money added for the next
 * round. A fixed project always closes: everything comes back.
 */
export function payoutOf(p: {
  principal: number;
  rateBp: number;
  mode: 'RECURRING' | 'FIXED';
  share: number;
  withdraw?: number;
  topUp?: number;
}) {
  const closes = p.mode === 'FIXED' || (p.withdraw ?? 0) >= p.principal;
  const back = closes ? p.principal : (p.withdraw ?? 0);
  const next = closes ? 0 : p.principal - back + (p.topUp ?? 0);
  return {
    closes,
    /** Money coming back out of the project (withdraw, or all of it when closing). */
    back,
    /** Everything landing in the pays-into account: share + money back. */
    total: p.share + back,
    /** The next round's money (0 when it closes). */
    next,
    nextExpected: expectedOf(next, p.rateBp),
    topUp: closes ? 0 : (p.topUp ?? 0),
  };
}

/**
 * The name a new project gets when none is typed: "Project 3" after two projects. When that one is taken (an earlier
 * project was deleted), the first number that is free, so numbers never run past how many projects there are.
 * `taken` = every account name (they are unique).
 */
export function nextProjectName(projects: string[], taken: string[] = projects) {
  const free = (n: number) => !taken.includes(`Project ${n}`);
  let n = projects.length + 1;
  if (!free(n)) for (n = 1; !free(n);) n++;
  return `Project ${n}`;
}
