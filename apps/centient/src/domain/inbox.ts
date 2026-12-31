// The Inbox's rules: which saved entry an incoming payment may duplicate. Pure; dates are YYYY-MM-DD.
import { daysBetween } from './forecast';

/** `accountId` null = the account is not known (a photo): any account's entry may be the same payment. */
export type Incoming = { accountId: string | null; amount: number; date: string };
export type Line = { entryId: string; accountId: string; amount: number; day: string };

/** Days between a payout's date and the money's: PAID may be tapped a few days after it arrived. */
export const PAYOUT_DAYS = 3;
// ponytail: every set of the nearest 10 payouts is tried (1,023 sums); more than that in a week needs a smarter search.
const PAYOUTS_TRIED = 10;
export type Payout = { accountId: string; amount: number; day: string };

/**
 * The payouts, already marked PAID, that this money looks like: into the same account, at most PAYOUT_DAYS apart, and
 * together exactly the amount (one transfer often pays several projects). The fewest that fit, the nearest first.
 */
export function payoutTwins<P extends Payout>(
  money: { accountId: string | null; amount: number; date: string },
  payouts: P[],
): P[] {
  const gap = (p: P) => Math.abs(daysBetween(p.day, money.date));
  const near = payouts
    .filter(
      p =>
        (money.accountId === null || p.accountId === money.accountId) &&
        p.amount <= money.amount &&
        gap(p) <= PAYOUT_DAYS,
    )
    .sort((a, b) => gap(a) - gap(b))
    .slice(0, PAYOUTS_TRIED);
  let best: P[] = [];
  const days = (set: P[]) => set.reduce((n, p) => n + gap(p), 0);
  for (let pick = 1; pick < 1 << near.length; pick++) {
    const set = near.filter((_, i) => pick & (1 << i));
    if (set.reduce((n, p) => n + p.amount, 0) !== money.amount) continue;
    if (
      !best.length ||
      set.length < best.length ||
      (set.length === best.length && days(set) < days(best))
    )
      best = set;
  }
  return best;
}

/**
 * For each incoming payment, the entry it looks like: same account (when known), same signed amount, at most a day apart
 * (the nearest day wins). An entry is offered to one payment only, so two coffees at the same price need two entries.
 */
export function suggestDuplicates(incoming: Incoming[], lines: Line[]): (string | null)[] {
  const taken = new Set<string>();
  return incoming.map(p => {
    const match = lines
      .filter(
        l =>
          !taken.has(l.entryId) &&
          (p.accountId === null || l.accountId === p.accountId) &&
          l.amount === p.amount &&
          Math.abs(daysBetween(l.day, p.date)) <= 1,
      )
      .sort(
        (a, b) => Math.abs(daysBetween(a.day, p.date)) - Math.abs(daysBetween(b.day, p.date)),
      )[0];
    if (!match) return null;
    taken.add(match.entryId);
    return match.entryId;
  });
}
