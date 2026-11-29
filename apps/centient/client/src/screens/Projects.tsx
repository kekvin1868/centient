// Projects tab (slice-earnings): money in other people's projects that pays a share each round. The list (UI round
// U1): OUT (money in projects) + EARNED this month, then a card per project; closed ones folded at the bottom. A
// card opens its page (U2): the same card, PAID · WITHDRAW · TOP UP keys, then the rounds, newest first.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { EditProjectSheet } from '../features/projects/EditProjectSheet';
import { HistorySheet } from '../features/projects/HistorySheet';
import { PaidSheet } from '../features/projects/PaidSheet';
import { NewProjectSheet } from '../features/projects/NewProjectSheet';
import { ProjectCard } from '../features/projects/ProjectCard';
import { WithdrawSheet } from '../features/projects/WithdrawSheet';
import { Page, type Back } from '../layouts/Page';
import { useSubPage } from '../layouts/useSubPage';
import { formatMoney } from '../lib/format';
import { catalog, nameOf } from '../lib/state';
import { dayWords } from '../models/dates';
import { persist } from '../models/query';
import {
  dayShort,
  projectApi,
  sortProjects,
  type ShownProject,
  useProjects,
} from '../models/project';
import { ConfirmSheet } from '../ui/ConfirmSheet';

function Hero({ left, right }: { left: [string, string]; right: [string, string] }) {
  return (
    <div className="mx-4 mt-2 flex justify-between gap-3 text-[13px] text-muted">
      <span>
        {left[0]}
        <strong className="block text-[22px] font-normal text-ink tabular-nums">{left[1]}</strong>
      </span>
      <span className="text-right">
        {right[0]}
        <strong className="block text-[22px] font-normal text-gain tabular-nums">{right[1]}</strong>
      </span>
    </div>
  );
}

function Key({
  label,
  onClick,
  main,
  off,
}: {
  label: string;
  onClick?: () => void;
  main?: boolean;
  off?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={off}
      onClick={onClick}
      className={`panel flex-1 rounded-sm py-3 text-[15px] ${main ? 'bg-pink text-white' : 'bg-raised'} ${off ? 'opacity-40' : 'active:opacity-70'}`}
    >
      {label}
    </button>
  );
}

function ProjectPage({ p, back }: { p: ShownProject; back: Back }) {
  const [sheet, setSheet] = useState<'paid' | 'withdraw' | 'undo' | 'history' | 'edit' | null>(
    null,
  );
  const [dropping, setDropping] = useState<string | null>(null);
  const money = (n: number) => formatMoney(n, p.currency);
  const lastPaid = p.rounds.find(r => r.paidOn && !r.history);
  return (
    <Page title={p.name} back={back}>
      <Hero left={['IN PROJECT', money(p.balance)]} right={['EARNED', money(p.earned)]} />
      <div className="mx-4 mt-3 flex flex-col gap-3">
        <ProjectCard p={p} />
        {p.current && (
          <>
            <div className="flex gap-2">
              <Key label="PAID" main onClick={() => setSheet('paid')} />
              {p.mode === 'RECURRING' && (
                <Key label="WITHDRAW" onClick={() => setSheet('withdraw')} />
              )}
              <Key label="TOP UP" off />
            </div>
            <p className="text-[13px] text-muted">
              Due {dayShort(p.current.dueOn)} · pays into{' '}
              {nameOf(catalog.value.accounts, p.paysIntoId)}
              {p.mode === 'FIXED' ? ' · fixed: everything comes back then' : ''}. Top up happens
              inside PAID, for the next round.
            </p>
          </>
        )}
      </div>
      {p.local ? (
        <p className="mx-4 mt-3 text-[13px] text-muted">
          Waiting to be sent: edit, past rounds and take back open once it is saved.
        </p>
      ) : (
        <button
          type="button"
          className="mx-4 mt-3 min-h-9 text-[14px] text-muted underline active:opacity-60"
          onClick={() => setSheet('edit')}
        >
          Edit terms ›
        </button>
      )}
      <EditProjectSheet
        key={`edit:${sheet === 'edit'}`}
        p={p}
        open={sheet === 'edit'}
        onClose={() => setSheet(null)}
      />
      <h3 className="section-title mx-4 mt-6">History</h3>
      <ul className="mx-4 flex flex-col">
        {p.rounds.map(r => (
          <li key={r.id} className="grid grid-cols-[1fr_auto] gap-x-2 border-b border-edge py-2.5">
            <span>Round {r.no}</span>
            <span className={`text-right tabular-nums ${r.paidOn ? 'text-gain' : 'text-muted'}`}>
              {r.paidOn ? `+${money(r.share ?? 0)}` : `~+${money(r.expected)}`}
            </span>
            <span className="text-[13px] text-muted">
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
            <span className="text-right text-[13px] text-muted tabular-nums">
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
  const [id, open, back] = useSubPage<string>();
  const [adding, setAdding] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const picked = data?.items.find(p => p.id === id);
  if (picked) return <ProjectPage p={picked} back={{ label: 'Projects', onBack: back }} />;

  const { open: running, closed } = sortProjects(data?.items ?? []);
  const t = data?.totals.find(x => x.currency === 'IDR') ?? data?.totals[0];
  const cur = t?.currency ?? 'IDR';
  const month = data ? dayWords(data.today, { month: 'short' }).toUpperCase() : '';
  return (
    <Page title="Projects">
      <Hero
        left={['OUT', formatMoney(t?.out ?? 0, cur)]}
        right={[`EARNED ${month}`, formatMoney(t?.earnedMonth ?? 0, cur)]}
      />
      <div className="mx-4 mt-4 flex flex-col gap-3">
        {data && !data.items.length && (
          <p className="text-[15px] text-muted">
            No projects yet. Add one you put money into: it tracks each round and its share.
          </p>
        )}
        {running.map(p => (
          <ProjectCard key={p.id} p={p} onOpen={() => open(p.id)} />
        ))}
      </div>
      <Block>
        <Button large rounded className="!bg-pink !text-white" onClick={() => setAdding(true)}>
          + New project
        </Button>
      </Block>
      {closed.length > 0 && (
        <div className="mx-4 mb-6 flex flex-col gap-3">
          <button
            type="button"
            className="text-left text-[15px] text-muted"
            aria-expanded={showClosed}
            onClick={() => setShowClosed(!showClosed)}
          >
            {showClosed ? '▾' : '▸'} Closed ({closed.length})
          </button>
          {showClosed &&
            closed.map(p => <ProjectCard key={p.id} p={p} onOpen={() => open(p.id)} />)}
        </div>
      )}
      <NewProjectSheet key={String(adding)} open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}
