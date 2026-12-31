// Project use cases (slice-earnings): money put into someone's project that pays a share each round. A project is
// an account of its own (kind PROJECT); its rounds and terms live in repos/projects.ts. Every money move is an
// ordinary entry: the money going in (a transfer, or an opening balance for a project already running), each
// share (income in Returns), money coming back and top ups (transfers).
import type { ServiceDeps } from '../../context';
import { RETURNS_CATEGORY } from '../../domain/categories';
import { jakartaToday, realDay } from '../../domain/cycle';
import { DomainError } from '../../domain/ledger';
import {
  bpOf,
  dayOf,
  dueOf,
  expectedOf,
  lateDays,
  nextStart,
  payoutOf,
  projectTotals,
} from '../../domain/rounds';
import type { Command } from '../../lib/schemas';
import type { RoundRow } from '../../repos/projects';
import type { AccountsService } from '../accounts/service';
import type { LedgerService } from '../ledger/service';

type Mode = 'RECURRING' | 'FIXED';

/** What PAID says about one project. `id` = the share entry's id made by the phone. */
export type Payout = {
  projectId: string;
  id?: string;
  paidOn: string;
  share: number;
  paysIntoId?: string;
  allBack?: boolean;
  topUp?: { amount: number; fromAccountId: string } | null;
};

/** Accounts a project can pay into: yours, not a person's tab, a project or a card. */
export const canHold = (kind: string) =>
  !['IOU', 'PROJECT', 'CREDIT_CARD', 'PAYLATER'].includes(kind);

export function createProjectsService({
  ws,
  now,
  repos,
  catalog,
  ledger,
  accounts,
}: ServiceDeps & { ledger: LedgerService; accounts: AccountsService }) {
  const today = () => jakartaToday(now());

  /** An account money can come from or go to (`canHold`). */
  async function ownAccount(id: string, what: string) {
    const a = (await catalog.load()).account(id).row;
    if (!canHold(a.kind) || a.archived_at)
      throw new DomainError(
        'PROJECT_ACCOUNT',
        `${what} must be one of your bank, e-wallet or cash accounts`,
      );
    return a;
  }

  function checkDay(d: string, what: string) {
    if (!realDay(d)) throw new DomainError('VALIDATION', `${what} is not a real date`);
    if (d > today()) throw new DomainError('PROJECT_FUTURE', `${what} can't be after today`);
  }

  type Listed = Awaited<ReturnType<typeof repos.projects.list>>;
  function find(all: Listed, projectId: string) {
    const project = all.projects.find(p => p.account_id === projectId);
    if (!project) throw new DomainError('NOT_FOUND', 'Project not found');
    const rounds = all.rounds.filter(r => r.project_id === projectId);
    const open = rounds.find(r => !r.paid_on) ?? null;
    const withdrawal = open ? (all.withdrawals.find(w => w.round_id === open.id) ?? null) : null;
    return { project, rounds, open, withdrawal, withdrawals: all.withdrawals };
  }
  const load = async (projectId: string) => find(await repos.projects.list(ws), projectId);

  const returns = async () => {
    const c = (await catalog.load()).categoryByName(RETURNS_CATEGORY);
    if (!c || c.kind !== 'INCOME')
      throw new DomainError(
        'NO_RETURNS_CATEGORY',
        `Create a "${RETURNS_CATEGORY}" income category first`,
      );
    return c;
  };

  /**
   * The writes of PAID, for one project or several paid by one transfer, for a caller that batches them with its own
   * (the Inbox marks its card in the same write). Each ends its open round with its share. Money asked back this round
   * (or everything, for a fixed project or a withdraw of it all) comes back too; a top up goes in for the next round:
   * the share as income in Returns, each money move a transfer, the round paid and the next one started (or the project
   * closed). `allBack` ends a project that would keep going: everything comes back with this share, on any day.
   * `inboxId` = the card the money came in with.
   */
  async function payoutStatements(list: Payout[], inboxId?: string) {
    if (new Set(list.map(i => i.projectId)).size < list.length)
      throw new DomainError('VALIDATION', 'A project can be paid once at a time');
    const all = await repos.projects.list(ws);
    const cmds: Command[] = [];
    const ids: (string | undefined)[] = [];
    const add = (cmd: Command, id?: string) => {
      cmds.push(cmd);
      ids.push(id);
    };
    const plans = [];
    for (const i of list) {
      const { project, open, withdrawal } = find(all, i.projectId);
      const name = project.name;
      if (!open || project.closed_on) throw new DomainError('PROJECT_CLOSED', `${name} is closed`);
      checkDay(i.paidOn, 'The payout day');
      if (i.paidOn < open.starts_on)
        throw new DomainError(
          'ROUND_NOT_STARTED',
          `The payout is before this round of ${name} started`,
        );
      const into = await ownAccount(i.paysIntoId ?? project.pays_into_id, 'Pays into');
      const topFrom = i.topUp ? await ownAccount(i.topUp.fromAccountId, 'Top up from') : null;
      for (const a of [into, topFrom])
        if (a && a.currency_code !== project.currency_code)
          throw new DomainError('PROJECT_CURRENCY', `${a.name} is not in ${project.currency_code}`);
      const out = payoutOf({
        principal: open.principal,
        rateBp: project.rate_bp,
        mode: i.allBack ? 'FIXED' : project.mode,
        share: i.share,
        withdraw: withdrawal?.amount,
        topUp: i.topUp?.amount,
      });
      const first = cmds.length;
      if (i.share > 0)
        add(
          {
            type: 'INCOME',
            accountId: into.id,
            categoryId: (await returns()).id,
            amount: i.share,
            date: i.paidOn,
            merchant: name,
            note: `Share · ${name}`,
          },
          i.id,
        );
      if (out.back > 0)
        add({
          type: 'TRANSFER',
          fromAccountId: i.projectId,
          toAccountId: into.id,
          amount: out.back,
          date: i.paidOn,
          note: out.closes ? `${name} closed` : `Withdraw · ${name}`,
        });
      if (topFrom && out.topUp > 0)
        add({
          type: 'TRANSFER',
          fromAccountId: topFrom.id,
          toAccountId: i.projectId,
          amount: out.topUp,
          date: i.paidOn,
          note: `Top up · ${name}`,
        });
      const next = out.closes
        ? null
        : {
            starts_on: nextStart(i.paidOn, dueOf(open.starts_on, project.round_days)),
            principal: out.next,
            expected: out.nextExpected,
          };
      plans.push({ open, next, on: i.paidOn, share: i.share, entries: [first, cmds.length] });
    }
    const made = await ledger.recordStatements(cmds, ids);
    const payouts = plans.map(p => ({
      entryIds: made.ids.slice(p.entries[0], p.entries[1]),
      closes: !p.next,
    }));
    return {
      payouts,
      stmts: [
        ...made.stmts,
        ...plans.flatMap((p, n) =>
          repos.projects.paidStatements(
            ws,
            p.open,
            { on: p.on, share: p.share, entryIds: payouts[n].entryIds, inboxId },
            p.next,
          ),
        ),
      ],
    };
  }

  return {
    /** Every project with its rounds, the open one worked out for today, and totals per currency. */
    async list() {
      const day = today();
      const month = day.slice(0, 7);
      const [all, balances, gone] = await Promise.all([
        repos.projects.list(ws),
        repos.entries.balances(ws),
        repos.projects.earnedByDeleted(ws, month),
      ]);
      const items = all.projects.map(p => {
        const rounds = all.rounds
          .filter(r => r.project_id === p.account_id)
          .map((r, i) => ({
            no: i + 1,
            id: r.id,
            startsOn: r.starts_on,
            dueOn: dueOf(r.starts_on, p.round_days),
            principal: r.principal,
            expected: r.expected,
            paidOn: r.paid_on,
            share: r.share,
            history: r.history === 1,
            withdrawn: all.withdrawals.find(w => w.round_id === r.id)?.amount ?? null,
          }));
        const open = rounds.find(r => !r.paidOn) ?? null;
        const withdrawal = open ? all.withdrawals.find(w => w.round_id === open.id) : undefined;
        return {
          id: p.account_id,
          name: p.name,
          currency: p.currency_code,
          balance: balances.accounts[p.account_id] ?? 0,
          ratePct: p.rate_bp / 100,
          roundDays: p.round_days,
          mode: p.mode,
          paysIntoId: p.pays_into_id,
          fromId: p.from_id,
          startedOn: p.started_on,
          closedOn: p.closed_on,
          earned: rounds.reduce((n, r) => n + (r.share ?? 0), 0),
          earnedMonth: rounds
            .filter(r => r.paidOn?.startsWith(month))
            .reduce((n, r) => n + (r.share ?? 0), 0),
          current: open && {
            ...open,
            day: dayOf(open.startsOn, p.round_days, day),
            lateDays: lateDays(open.dueOn, day),
            withdrawal: withdrawal
              ? { amount: withdrawal.amount, requestedOn: withdrawal.requested_on }
              : null,
          },
          // Newest first, as the page lists them.
          rounds: rounds.reverse(),
        };
      });
      // `gone` goes along so the phone can add its waiting changes and total again.
      return { today: day, items, gone, totals: projectTotals(items, gone) };
    },

    /**
     * Adds a project. New money moves from `fromAccountId` on `startedOn`; without it the project was already
     * running and the money left your bank before, so it becomes the project's opening balance (no transfer).
     * `id` = the account id the phone made: one already a project is a repeat and writes nothing.
     */
    async create(i: {
      id?: string;
      name: string;
      amount: number;
      fromAccountId?: string | null;
      ratePct: number;
      roundDays: number;
      mode: Mode;
      paysIntoId: string;
      startedOn: string;
    }) {
      if (i.id && (await repos.projects.has(ws, i.id))) return i.id;
      checkDay(i.startedOn, 'The start day');
      const into = await ownAccount(i.paysIntoId, 'Pays into');
      const from = i.fromAccountId ? await ownAccount(i.fromAccountId, 'Money from') : null;
      if (from && from.currency_code !== into.currency_code)
        throw new DomainError(
          'PROJECT_CURRENCY',
          'Money from and Pays into must be in the same currency',
        );
      const rate = bpOf(i.ratePct);
      const id = i.id ?? crypto.randomUUID();
      // ponytail: the account + project and the money going in are two writes (the money needs the account in the
      // catalog); if the second fails the project shows Rp0 and Update balance fixes it.
      await repos.batch([
        ...repos.projects.createStatements(
          ws,
          {
            account_id: id,
            rate_bp: rate,
            round_days: i.roundDays,
            mode: i.mode,
            pays_into_id: into.id,
            from_id: from?.id ?? null,
            started_on: i.startedOn,
          },
          { starts_on: i.startedOn, principal: i.amount, expected: expectedOf(i.amount, rate) },
          { name: i.name.trim(), currency_code: into.currency_code },
        ),
      ]);
      catalog.invalidate();
      if (from)
        await ledger.record([
          {
            type: 'TRANSFER',
            fromAccountId: from.id,
            toAccountId: id,
            amount: i.amount,
            date: i.startedOn,
            note: `Into ${i.name.trim()}`,
          },
        ]);
      else await accounts.reconcile(id, { actual: i.amount });
      return id;
    },

    payoutStatements,

    /** PAID for one project (see `payoutStatements`). */
    async paid(projectId: string, i: Omit<Payout, 'projectId'>) {
      const { payouts, stmts } = await payoutStatements([{ ...i, projectId }]);
      await repos.batch(stmts);
      return payouts[0];
    },

    /**
     * Takes the last payout back (a wrong tap on PAID): its entries are deleted, the round it opened goes (only
     * while nothing was logged on it), and the paid round is open again.
     */
    async unpaid(projectId: string) {
      const { rounds, withdrawals } = await load(projectId);
      const live = rounds.filter(r => !r.history);
      const paid = [...live].reverse().find(r => r.paid_on) as RoundRow | undefined;
      if (!paid) throw new DomainError('NOTHING_PAID', 'No payout to take back');
      const opened = live.find(r => !r.paid_on) ?? null;
      if (opened && withdrawals.some(w => w.round_id === opened.id))
        throw new DomainError('ROUND_STARTED', 'Cancel the withdraw on the next round first');
      const entryIds: string[] = JSON.parse(paid.entry_ids ?? '[]');
      await repos.batch([
        ...entryIds.flatMap(e => repos.entries.removeStatements(ws, e)),
        ...repos.projects.unpaidStatements(ws, paid, opened),
      ]);
    },

    /** Asks money back this round; it comes back at the round's end (PAID). All of it = the project closes then. */
    async withdraw(projectId: string, i: { amount: number }) {
      const { open, project } = await load(projectId);
      if (!open || project.closed_on)
        throw new DomainError('PROJECT_CLOSED', 'This project is closed');
      if (project.mode === 'FIXED')
        throw new DomainError('PROJECT_FIXED', 'A fixed project pays everything back at its end');
      if (i.amount > open.principal)
        throw new DomainError('WITHDRAW_OVER', 'That is more than the project holds');
      await repos.projects.withdraw(ws, open.id, i.amount, today());
    },

    async cancelWithdraw(projectId: string) {
      const { open } = await load(projectId);
      if (open) await repos.projects.cancelWithdraw(ws, open.id);
    },

    /**
     * A past round typed in for the record: before the project's first round, paid with `share`, and as long as
     * its rounds are. Nothing is logged (your bank balance already holds that money), so only the project's totals
     * see it.
     */
    async addHistory(
      projectId: string,
      i: { startsOn: string; paidOn: string; share: number; principal?: number },
    ) {
      const { project, rounds } = await load(projectId);
      checkDay(i.paidOn, 'The payout day');
      if (!realDay(i.startsOn))
        throw new DomainError('VALIDATION', 'The start day is not a real date');
      const first = rounds.find(r => !r.history)!;
      if (i.paidOn > first.starts_on)
        throw new DomainError('HISTORY_AFTER', 'A past round ends before the tracked rounds start');
      if (i.paidOn !== dueOf(i.startsOn, project.round_days))
        throw new DomainError(
          'HISTORY_LENGTH',
          `A round of this project is ${project.round_days} days long`,
        );
      const principal = i.principal ?? first.principal;
      await repos.batch([
        repos.projects.historyStatement(ws, project.account_id, {
          starts_on: i.startsOn,
          principal,
          expected: expectedOf(principal, project.rate_bp),
          paid_on: i.paidOn,
          share: i.share,
        }),
      ]);
    },

    async removeHistory(projectId: string, roundId: string) {
      await load(projectId);
      await repos.projects.deleteRound(ws, roundId);
    },

    /**
     * New terms. A new rate re-prices the open round's expected share; a new length moves its due day too (the due
     * day is always start + length); mode and pays into count from the next payout.
     */
    async update(
      projectId: string,
      i: { name?: string; ratePct?: number; roundDays?: number; mode?: Mode; paysIntoId?: string },
    ) {
      const { project, open, withdrawal } = await load(projectId);
      if (i.paysIntoId) await ownAccount(i.paysIntoId, 'Pays into');
      if (i.mode === 'FIXED' && withdrawal)
        throw new DomainError(
          'PROJECT_FIXED',
          'Cancel the withdraw first: a fixed project pays it all back',
        );
      if (i.name) {
        await accounts.update(projectId, { name: i.name });
      }
      const rate = i.ratePct === undefined ? undefined : bpOf(i.ratePct);
      await repos.projects.update(ws, projectId, {
        rate_bp: rate,
        round_days: i.roundDays,
        mode: i.mode,
        pays_into_id: i.paysIntoId,
      });
      if (open && rate !== undefined && rate !== project.rate_bp)
        await repos.projects.setRound(
          ws,
          open.id,
          open.principal,
          expectedOf(open.principal, rate),
        );
    },

    /**
     * Deletes a project. What it still holds moves to `toAccountId` as an ordinary transfer today (null = it never
     * came back: no balance changes, and its starting balance leaves the log with it, or it would read as money in).
     * Shares already paid stay as income. Money and delete are one write.
     */
    async remove(projectId: string, i: { toAccountId: string | null }) {
      const { project } = await load(projectId);
      const held = (await repos.entries.balances(ws)).accounts[projectId] ?? 0;
      const to = i.toAccountId ? await ownAccount(i.toAccountId, 'Money back to') : null;
      if (to && to.currency_code !== project.currency_code)
        throw new DomainError('PROJECT_CURRENCY', `${to.name} is not in ${project.currency_code}`);
      const back =
        to && held > 0
          ? await ledger.recordStatements([
              {
                type: 'TRANSFER',
                fromAccountId: projectId,
                toAccountId: to.id,
                amount: held,
                date: today(),
                note: `${project.name} deleted`,
              },
            ])
          : null;
      const opening = !to && held > 0 ? await repos.projects.openingEntry(ws, projectId) : null;
      await repos.batch([
        ...(back?.stmts ?? []),
        ...(opening ? repos.entries.removeStatements(ws, opening) : []),
        repos.projects.removeStatement(ws, projectId, new Date(now()).toISOString()),
      ]);
      catalog.invalidate();
    },
  };
}

export type ProjectsService = ReturnType<typeof createProjectsService>;
