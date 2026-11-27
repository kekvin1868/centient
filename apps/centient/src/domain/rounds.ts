// Projects (slice-earnings): the maths of a round. Pure, shared with the web app. A round starts on a day, is due
// `roundDays` later, and expects `rate` of the money in it. A payout (on any day, early or late) ends it; a
// recurring project's next round starts on the payout day, so dates follow the real payouts.
import { addDays } from './cycle';
import { daysBetween } from './forecast';

/** "4" or "3.75" percent → basis points (400, 375). */
export const bpOf = (pct: number) => Math.round(pct * 100);

/** The share a round expects: money in it × rate, rounded to the currency's minor unit. */
export const expectedOf = (principal: number, rateBp: number) =>
  Math.round((principal * rateBp) / 10_000);

/** The day a round starting on `startsOn` is due. */
export const dueOf = (startsOn: string, roundDays: number) => addDays(startsOn, roundDays);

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
