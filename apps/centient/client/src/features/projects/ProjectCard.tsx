// One project as a card (UI round U1): name and money in it, a day-by-day round bar (one block per day of the
// round, yellow once late), the round's chip, rate and the share expected. A withdraw waiting shows a flat
// REQUESTED stamp (CLOSING when it is all of it) and what stays vs what comes back (U5). The list and the
// project's page draw the same card.
import { formatMoney } from '../../lib/format';
import { roundChip, type ShownProject } from '../../models/project';

const CHIP = {
  due: 'bg-raised-2 text-ink',
  soon: 'bg-miku text-on-miku',
  late: 'bg-warn text-on-tone',
} as const;

export function RoundBar({ days, lit, late }: { days: number; lit: number; late: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-2.5 gap-px border border-ink bg-raised-2"
      style={{ gridTemplateColumns: `repeat(${Math.min(days, 60)}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: Math.min(days, 60) }, (_, i) => (
        <i
          key={i}
          className={
            i < Math.round((lit / days) * Math.min(days, 60))
              ? late
                ? 'bg-warn'
                : 'bg-miku'
              : 'bg-transparent'
          }
        />
      ))}
    </span>
  );
}

export function ProjectCard({ p, onOpen }: { p: ShownProject; onOpen?: () => void }) {
  const r = p.current;
  const chip = roundChip(p);
  const wd = r?.withdrawal;
  const closing = wd && wd.amount >= r.principal;
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[17px]">{p.name}</span>
          {p.waiting && (
            <span className="shrink-0 text-[12px] text-muted" title="Waiting to be sent">
              ⏳ WAITING
            </span>
          )}
        </span>
        <span className="money tabular-nums">{formatMoney(p.balance, p.currency)}</span>
      </span>
      {wd && (
        <span className="flex items-center justify-between gap-2 text-[13px] text-muted">
          <span>
            {closing ? 'all of it' : 'stays'}{' '}
            {!closing && (
              <b className="text-ink">{formatMoney(r.principal - wd.amount, p.currency)}</b>
            )}{' '}
            → back <b className="text-ink">{formatMoney(wd.amount, p.currency)}</b>
          </span>
          <span className="shrink-0 border-2 border-negative px-1.5 text-[12px] text-negative">
            {closing ? 'CLOSING' : 'REQUESTED'}
          </span>
        </span>
      )}
      <RoundBar days={p.roundDays} lit={r ? r.day : p.roundDays} late={Boolean(r?.lateDays)} />
      <span className="flex items-center justify-between gap-2 text-[13px] text-muted">
        <span className="flex items-center gap-2">
          <span className={`rounded-sm px-1.5 py-px text-[12px] ${CHIP[chip.tone]}`}>
            {chip.text}
          </span>
          {p.ratePct}%
        </span>
        {r ? (
          <span className="tabular-nums text-gain">~+{formatMoney(r.expected, p.currency)}</span>
        ) : (
          <span className="tabular-nums">+{formatMoney(p.earned, p.currency)} earned</span>
        )}
      </span>
    </>
  );
  const cls = 'panel flex w-full flex-col gap-2 rounded-md bg-raised p-3 text-left';
  return onOpen ? (
    <button type="button" className={`${cls} active:opacity-70`} onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
