// What a PAID dialog holds for one project's payout and what it comes to: the share, the money back, the next round.
// The dialog for one project (PaidSheet) and the one for several (FromProject) work on the same thing.
import { jakartaToday } from '../../models/dates';
import {
  bpOf,
  dueOf,
  nextStart,
  payoutOf,
  type Paid,
  type Project,
  type ShownProject,
} from '../../models/project';
import { uuid } from '../../models/outbox';

const JT = 1_000_000;

export type Pay = {
  /** The share entry's id: made once per dialog, so a save sent twice lands once. */
  id: string;
  /** Not there = not typed yet: the expected share, or what arrived less the money back. null = emptied. */
  share?: number | null;
  /** Ends here with everything back, without asking for a withdraw first. */
  allBack: boolean;
  /** Top up: none, or how much. "Fill to" = the most this project ever held. */
  top: 'none' | 'fill' | 'jt' | 'other';
  other: number | null;
  topFrom: string;
};
export const blankPay = (topFrom: string): Pay => ({
  id: uuid(),
  allBack: false,
  top: 'none',
  other: null,
  topFrom,
});

/** The money, as far as it is known: off an Inbox card all of it, typed by hand maybe only the day. */
export type Money = { amount: number | null; on: string; accountId: string | null };

/** A payout worked out for a payout day. `arrived` = the whole amount that came in for this project, if known. */
export function workOut(p: Project, pay: Pay, on: string, arrived: number | null = null) {
  const r = p.current!;
  const withdraw = r.withdrawal?.amount ?? 0;
  const stays = r.principal - Math.min(withdraw, r.principal);
  const most = Math.max(...p.rounds.map(x => x.principal), r.principal);
  const topUp = { none: 0, fill: Math.max(0, most - stays), jt: JT, other: pay.other ?? 0 }[
    pay.top
  ];
  const plan = (share: number) =>
    payoutOf({
      principal: r.principal,
      rateBp: bpOf(p.ratePct),
      mode: pay.allBack ? 'FIXED' : p.mode,
      share,
      withdraw: withdraw || undefined,
      topUp: topUp || undefined,
    });
  const share =
    pay.share !== undefined
      ? pay.share
      : arrived === null
        ? r.expected
        : Math.max(0, arrived - plan(0).back);
  const from = nextStart(on, r.dueOn);
  return {
    ...plan(share ?? 0),
    share,
    stays,
    most,
    /** The next round's days. */
    from,
    to: dueOf(from, p.roundDays),
    // A fixed project, or a withdraw of it all, ends anyway: nothing to choose.
    canGoOn: p.mode === 'RECURRING' && withdraw < r.principal,
    error:
      share === null
        ? 'Enter the share'
        : on < r.startsOn
          ? 'That day is before this round started'
          : on > jakartaToday()
            ? "The payout day can't be after today"
            : pay.top === 'other' && !pay.other
              ? 'Enter the top up'
              : null,
  };
}
export type Work = ReturnType<typeof workOut>;

/** One project's payout, ready to save: straight to the outbox (`projectQueue.paid`) or with an Inbox card. */
export type PaidRow = {
  p: ShownProject;
  json: Paid & { id: string; paysIntoId: string; topUp: NonNullable<Paid['topUp']> | null };
  out: Work;
};
export const paidRow = (
  p: ShownProject,
  pay: Pay,
  out: Work,
  on: string,
  into: string,
): PaidRow => ({
  p,
  out,
  json: {
    id: pay.id,
    paidOn: on,
    share: out.share ?? 0,
    paysIntoId: into,
    ...(pay.allBack && { allBack: true }),
    topUp: out.topUp ? { amount: out.topUp, fromAccountId: pay.topFrom } : null,
  },
});

/** What a saved payout says, from an Inbox card and from the entry form. */
export const paidToast = (rows: PaidRow[]) =>
  rows.length > 1 ? `Paid · ${rows.length} projects` : 'Paid';
