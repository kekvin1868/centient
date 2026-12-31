// Projects tab (slice-earnings): money in other people's projects that pays a share each round. The list (reworked
// 2026-12-24): how much is in projects, big, how it is split, and what they pay in an average month; what was earned
// this month beside the next payout; then a card per project, closed ones folded at the bottom. A card opens its page (U2): its money and round,
// PAID · WITHDRAW · TOP UP keys, the rounds, newest first, and Delete last.
import { Block, Button } from 'konsta/react';
import { useState, type ReactNode } from 'react';
import { DeleteProjectSheet } from '../features/projects/DeleteProjectSheet';
import { EditProjectSheet } from '../features/projects/EditProjectSheet';
import { HistorySheet } from '../features/projects/HistorySheet';
import { PaidSheet } from '../features/projects/PaidSheet';
import { NewProjectSheet } from '../features/projects/NewProjectSheet';
import { Plant, stageOf } from '../features/projects/Plant';
import { ProjectCard, RoundLine, termsWords } from '../features/projects/ProjectCard';
import { WithdrawSheet } from '../features/projects/WithdrawSheet';
import { Page, type Back } from '../layouts/Page';
import { useSubPage } from '../layouts/useSubPage';
import { formatMoney } from '../lib/format';
import { catalog, nameOf } from '../lib/state';
import { dayWords } from '../models/dates';
import { persist } from '../models/query';
import {
  dayShort,
  isEarly,
  lookAt,
  monthlyOf,
  paysInto,
  projectApi,
  sortProjects,
  type ShownProject,
  useProjects,
} from '../models/project';
import { BigMoney } from '../ui/BigMoney';
import { CoinStack } from '../ui/CoinStack';
import { ConfirmSheet } from '../ui/ConfirmSheet';
import { Key } from '../ui/Key';
import { Tag } from '../ui/Tag';

/** The money that is in there: one big number on a filled panel, with a picture or a bar beside it. */
function Hero({
  look,
  label,
  minor,
  currency,
  inset,
  picture,
  children,
}: {
  look: string;
  label: string;
  minor: number;
  currency: string;
  /** Pixels the number can't use (padding, picture). */
  inset: number;
  picture?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={`${look} panel halftone relative mx-4 mt-3 flex items-center gap-3 rounded-md bg-[var(--proj)] p-3.5 text-on-violet`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-[15px]">{label}</p>
        <BigMoney minor={minor} currency={currency} max={40} inset={inset} />
        {children}
      </div>
      {picture}
    </section>
  );
}

/** A small box with one number: what it is, the number, one line about it. */
function Stat({
  label,
  value,
  sub,
  look,
}: {
  label: string;
  value: string;
  sub: string;
  /** The project it is about, in its colour; none = money earned, green. */
  look?: string;
}) {
  return (
    <p
      className={`flex min-w-0 flex-1 flex-col gap-1 rounded-md p-3 ${look ? `${look} panel bg-[var(--proj)] text-on-violet` : 'payouts border-2'}`}
    >
      <span className="text-[14px]">{label}</span>
      <b
        className={`text-[20px] font-bold leading-tight tabular-nums ${look ? '' : 'payouts-amount'}`}
      >
        {value}
      </b>
      <span className="line-clamp-2 text-[14px]">{sub}</span>
    </p>
  );
}

/** What the running projects pay in an average month: an estimate, so "~" and a line that says what it assumes. */
function Monthly({ items, currency }: { items: ShownProject[]; currency: string }) {
  const amount = monthlyOf(items);
  if (!amount) return null;
  return (
    <div className="flex items-center gap-2.5">
      <CoinStack />
      <p className="flex min-w-0 flex-col">
        <b
          key={amount}
          className="text-[20px] font-bold leading-tight tabular-nums [animation:pop_.45s_steps(1)]"
        >
          ~+{formatMoney(amount, currency)} a month
        </b>
        <span className="text-[14px]">
          {items.some(p => p.mode === 'FIXED')
            ? 'On average. Projects that pay once are left out.'
            : 'On average, if all pay their share'}
        </span>
      </p>
    </div>
  );
}

/** Each project's part of the money, in its card's colour. The cards under it say the same in numbers. */
function Split({ items, looks }: { items: ShownProject[]; looks: Map<string, string> }) {
  return (
    <span aria-hidden="true" className="flex h-4 border border-on-violet">
      {items.map(p => (
        <i
          key={p.id}
          className={`${looks.get(p.id)} border-r border-on-violet bg-[var(--proj)] last:border-r-0`}
          style={{ flexGrow: Math.max(p.balance, 1) }}
        />
      ))}
    </span>
  );
}

function ProjectPage({ p, look, back }: { p: ShownProject; look: string; back: Back }) {
  const [sheet, setSheet] = useState<
    'paid' | 'withdraw' | 'undo' | 'history' | 'edit' | 'delete' | null
  >(null);
  const [dropping, setDropping] = useState<string | null>(null);
  const money = (n: number) => formatMoney(n, p.currency);
  const lastPaid = p.rounds.find(r => r.paidOn && !r.history);
  const { accounts } = catalog.value;
  // The same account PAID fills in: another one while its own is hidden.
  const into = paysInto(p);
  return (
    <Page title={p.name} back={back}>
      <Hero
        look={look}
        label="In this project"
        minor={p.balance}
        currency={p.currency}
        inset={150}
        picture={<Plant stage={stageOf(p)} size={64} />}
      >
        <p
          key={termsWords(p)}
          className="flex items-center gap-2 text-[15px] [animation:pop_.45s_steps(1)]"
        >
          {termsWords(p)}
          {p.waiting && <Tag>⏳ Waiting</Tag>}
        </p>
      </Hero>
      <div className={`${look} mx-4 mt-3 flex flex-col gap-3`}>
        {/* New terms flash the round they changed. */}
        <div
          key={`${p.current?.expected}:${p.roundDays}`}
          className="panel flex flex-col gap-2.5 rounded-md bg-raised p-3 [animation:pop_.45s_steps(1)]"
        >
          <RoundLine p={p} />
        </div>
        {p.current && p.earned > 0 && (
          <p className="payouts flex items-center justify-between gap-2 rounded-md border-2 px-3 py-2 text-[15px]">
            Earned so far
            <b className="payouts-amount text-[20px] font-bold tabular-nums">+{money(p.earned)}</b>
          </p>
        )}
        {p.current && (
          <>
            <div className="flex gap-2">
              <Key
                label={isEarly(p.current) ? 'PAID EARLY' : 'PAID'}
                main
                onClick={() => setSheet('paid')}
              />
              {p.mode === 'RECURRING' && (
                <Key label="WITHDRAW" onClick={() => setSheet('withdraw')} />
              )}
              <Key label="TOP UP" disabled />
            </div>
            <p className="text-[14px] text-muted">
              Pays into {nameOf(accounts, into)}
              {accounts.find(a => a.id === p.paysIntoId)?.archived_at &&
                into !== p.paysIntoId &&
                ` while ${nameOf(accounts, p.paysIntoId)} is hidden`}
              . Top up inside PAID.
            </p>
          </>
        )}
      </div>
      {p.local ? (
        <p className="mx-4 mt-3 text-[14px] text-muted">
          Waiting to be sent. You can change it once it is saved.
        </p>
      ) : (
        <button
          type="button"
          className="mx-4 mt-1 min-h-11 text-[14px] text-muted underline active:opacity-60"
          onClick={() => setSheet('edit')}
        >
          Edit terms ›
        </button>
      )}
      <EditProjectSheet
        key={`edit:${sheet === 'edit'}`}
        p={p}
        look={look}
        open={sheet === 'edit'}
        // A save can end after this sheet was closed: it must not close the one opened since.
        onClose={() => setSheet(s => (s === 'edit' ? null : s))}
      />
      <h3 className="section-title mx-4 mt-6">History</h3>
      <ul className="mx-4 flex flex-col">
        {p.rounds.map(r => (
          <li key={r.id} className="grid grid-cols-[1fr_auto] gap-x-2 border-b border-edge py-2.5">
            <span>Round {r.no}</span>
            <span className={`text-right tabular-nums ${r.paidOn ? 'text-gain' : 'text-muted'}`}>
              {r.paidOn ? `+${money(r.share ?? 0)}` : `~+${money(r.expected)}`}
            </span>
            <span className="text-[14px] text-muted">
              {r.history && (
                <button
                  type="button"
                  aria-label={`Remove round ${r.no}`}
                  className="mr-1 bg-raised-2 px-1 text-ink active:opacity-60"
                  onClick={() => setDropping(r.id)}
                >
                  HISTORY ✕
                </button>
              )}
              {dayShort(r.startsOn)} →{' '}
              {r.paidOn ? `paid ${dayShort(r.paidOn)}` : `due ${dayShort(r.dueOn)}`}
              {r.withdrawn ? ` · withdrew ${money(r.withdrawn)}` : ''}
            </span>
            <span className="text-right text-[14px] text-muted tabular-nums">
              {r.paidOn && r.principal
                ? `${(((r.share ?? 0) / r.principal) * 100).toFixed(2).replace(/\.?0+$/, '')}%`
                : `${money(r.principal)}`}
            </span>
          </li>
        ))}
      </ul>
      {!p.local && (
        <Block>
          <Button large rounded tonal onClick={() => setSheet('history')}>
            + Add past round
          </Button>
        </Block>
      )}
      <HistorySheet
        key={`history:${sheet === 'history'}`}
        p={p}
        open={sheet === 'history'}
        onClose={() => setSheet(null)}
      />
      <ConfirmSheet
        open={dropping !== null}
        message="Remove this past round? It is only a record: no money moves."
        confirmLabel="REMOVE"
        onConfirm={async () => {
          if (dropping && (await persist(() => projectApi.removeHistory(p.id, dropping))))
            setDropping(null);
        }}
        onCancel={() => setDropping(null)}
      />
      {lastPaid && !p.waiting && (
        <Block>
          <Button large rounded tonal onClick={() => setSheet('undo')}>
            Take back the last payout
          </Button>
        </Block>
      )}
      {!p.waiting && (
        <Block>
          <Button large rounded tonal onClick={() => setSheet('delete')}>
            <span className="font-bold text-negative">Delete project</span>
          </Button>
        </Block>
      )}
      <DeleteProjectSheet
        key={`delete:${sheet === 'delete'}`}
        p={p}
        look={look}
        open={sheet === 'delete'}
        onClose={() => setSheet(null)}
        onDeleted={back.onBack}
      />
      {p.current && (
        <PaidSheet
          key={`${p.current.id}:${sheet === 'paid'}`}
          p={p}
          open={sheet === 'paid'}
          onClose={() => setSheet(null)}
        />
      )}
      {p.current && (
        <WithdrawSheet
          key={String(sheet === 'withdraw')}
          p={p}
          open={sheet === 'withdraw'}
          onClose={() => setSheet(null)}
        />
      )}
      <ConfirmSheet
        open={sheet === 'undo'}
        message={`Take back round ${lastPaid?.no}'s payout? Its entries are deleted and the round is open again.`}
        confirmLabel="TAKE BACK"
        onConfirm={async () => {
          if (await persist(() => projectApi.unpaid(p.id))) setSheet(null);
        }}
        onCancel={() => setSheet(null)}
      />
    </Page>
  );
}

export function Projects() {
  const { data } = useProjects();
  const [id, open, back, returned] = useSubPage<string>();
  const [adding, setAdding] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const looks = new Map(data?.items.map((p, i) => [p.id, lookAt(i)]));
  const picked = data?.items.find(p => p.id === id);
  if (picked)
    return (
      <ProjectPage
        p={picked}
        look={looks.get(picked.id)!}
        back={{ label: 'Projects', onBack: back }}
      />
    );

  const { open: running, closed } = sortProjects(data?.items ?? []);
  const t = data?.totals.find(x => x.currency === 'IDR') ?? data?.totals[0];
  const cur = t?.currency ?? 'IDR';
  const mine = running.filter(p => p.currency === cur);
  const next = running[0]?.current ? running[0] : undefined;
  // Deleted projects' shares count too: deleting one doesn't take back what it paid.
  const earned = t?.earned ?? 0;
  return (
    <Page title="Projects" returned={returned}>
      {data && !data.items.length ? (
        <section className="proj-4 panel halftone relative mx-4 mt-3 flex items-center gap-4 rounded-md bg-[var(--proj)] p-4 text-on-violet">
          <Plant stage="sprout" size={72} />
          <p className="text-[17px]">
            <b className="font-bold">No projects yet.</b> Put money in one. It pays you a share each
            round.
          </p>
        </section>
      ) : (
        <>
          <Hero
            look="proj-4"
            label={`In ${mine.length} project${mine.length === 1 ? '' : 's'}`}
            minor={t?.out ?? 0}
            currency={cur}
            inset={64}
          >
            {mine.length > 1 && <Split items={mine} looks={looks} />}
            <Monthly items={mine} currency={cur} />
          </Hero>
        </>
      )}
      {(data?.items.length !== 0 || earned > 0) && (
        <div className="mx-4 mt-3 flex gap-2">
          <Stat
            label={data ? `Earned in ${dayWords(data.today, { month: 'long' })}` : 'Earned'}
            value={`+${formatMoney(t?.earnedMonth ?? 0, cur)}`}
            sub={`${formatMoney(earned, cur)} in all`}
          />
          {next && (
            <Stat
              look={looks.get(next.id)}
              label={next.current!.lateDays ? 'Late payout' : 'Next payout'}
              value={`+${formatMoney(next.current!.expected, next.currency)}`}
              sub={`${dayShort(next.current!.dueOn)} · ${next.name}`}
            />
          )}
        </div>
      )}
      <div className="mx-4 mt-6 flex flex-col gap-3">
        {running.map(p => (
          <ProjectCard key={p.id} p={p} look={looks.get(p.id)!} onOpen={() => open(p.id)} />
        ))}
      </div>
      <Block>
        <Button large rounded onClick={() => setAdding(true)}>
          + New project
        </Button>
      </Block>
      {closed.length > 0 && (
        <div className="mx-4 mb-6 flex flex-col gap-3">
          <button
            type="button"
            className="min-h-11 text-left text-[15px] text-muted"
            aria-expanded={showClosed}
            onClick={() => setShowClosed(!showClosed)}
          >
            {showClosed ? '▾' : '▸'} Closed ({closed.length})
          </button>
          {showClosed &&
            closed.map(p => (
              <ProjectCard key={p.id} p={p} look={looks.get(p.id)!} onOpen={() => open(p.id)} />
            ))}
        </div>
      )}
      <NewProjectSheet key={String(adding)} open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}
