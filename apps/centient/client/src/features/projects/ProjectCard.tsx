// One project as a card: its plant and name in its own colour, the money in it, the round as a bar (one block per
// day), what is left of the round and what the payout should be. A withdraw waiting adds a REQUESTED tag (CLOSING when
// it is all of it) with what comes back and what stays. The project's page shows the same round (RoundLine).
import { formatMoney } from '../../lib/format';
import { dayShort, roundChip, type ShownProject } from '../../models/project';
import { Tag } from '../../ui/Tag';
import { Plant, stageOf } from './Plant';

/** "5% every 14 days", or "5% after 14 days" for one that stops. */
export const termsWords = (p: Pick<ShownProject, 'ratePct' | 'roundDays' | 'mode'>) =>
  `${p.ratePct}% ${p.mode === 'FIXED' ? 'after' : 'every'} ${p.roundDays === 1 ? 'day' : `${p.roundDays} days`}`;

/** One block per day (60 at most): lit ones are filled and outlined, so the bar reads without its colour. */
function RoundBar({ days, day, late }: { days: number; day: number; late: boolean }) {
  const blocks = Math.min(days, 60);
  const lit = Math.round((day / days) * blocks);
  return (
    <span
      aria-hidden="true"
      className="grid h-4 border border-ink bg-raised-2"
      style={{ gridTemplateColumns: `repeat(${blocks}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: blocks }, (_, i) => (
        <i
          key={i}
          className={
            i < lit
              ? `border-r border-on-violet ${late ? 'bg-warn' : 'bg-[var(--proj)]'}`
              : i < blocks - 1
                ? 'border-r border-edge'
                : ''
          }
        />
      ))}
    </span>
  );
}

/** The open round: its bar, how long is left, when it pays and about how much. */
export function RoundLine({ p }: { p: ShownProject }) {
  const r = p.current;
  const chip = roundChip(p);
  const wd = r?.withdrawal;
  const closing = wd && wd.amount >= r.principal;
  const money = (n: number) => formatMoney(n, p.currency);
  return (
    <>
      {r && <RoundBar days={p.roundDays} day={r.day} late={r.lateDays > 0} />}
      <span className="flex flex-wrap items-center justify-between gap-2">
        <Tag tone={chip.tone}>{chip.text}</Tag>
        <span className="ml-auto flex items-baseline gap-2 whitespace-nowrap text-[14px] text-muted">
          {r ? dayShort(r.dueOn) : 'Earned'}
          <b className="text-[17px] font-bold text-gain tabular-nums">
            +{money(r ? r.expected : p.earned)}
          </b>
        </span>
      </span>
      {wd && (
        <span className="flex items-center justify-between gap-2 border-t border-edge pt-2 text-[14px]">
          <Tag tone="pink">{closing ? 'Closing' : 'Requested'}</Tag>
          <span className="flex flex-col text-right">
            <b className="font-bold">{money(wd.amount)} back</b>
            {!closing && <span>{money(r.principal - wd.amount)} stays</span>}
          </span>
        </span>
      )}
    </>
  );
}

export function ProjectCard({
  p,
  look,
  onOpen,
}: {
  p: ShownProject;
  look: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${look} panel flex w-full flex-col gap-2.5 rounded-md bg-raised p-3 text-left active:opacity-70`}
    >
      <span className="flex items-center gap-3">
        <Plant stage={stageOf(p)} size={48} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2">
            <b className="truncate text-[17px] font-bold">{p.name}</b>
            {p.waiting && (
              <span className="shrink-0" title="Waiting to be sent">
                <Tag>⏳ Waiting</Tag>
              </span>
            )}
          </span>
          <b className="money text-[20px] font-bold tabular-nums">
            {formatMoney(p.balance, p.currency)}
          </b>
          <span className="text-[14px] text-muted">{termsWords(p)}</span>
        </span>
      </span>
      <RoundLine p={p} />
    </button>
  );
}
