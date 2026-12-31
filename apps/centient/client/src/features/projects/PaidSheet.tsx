// PAID (UI round U4 + U-T): ends the open round. Three boxes in order, each its own colour, none a button's:
// ① THIS ROUND (paper: money in it, the share, editable), ② NEXT ROUND (violet, the new plan: what stays in, a top
// up, the new expected share; or CLOSES), ③ COMING TO <account> (teal: share + money back = TOTAL). The submit
// key is Miku red. "All back" in ② ends a project that would keep going, on the payout day. Top up lives only here (U-T): chips Fill to <the most it held> / +1jt / Other.
import { Block, Button } from 'konsta/react';
import { useState, type ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { daysBetween, jakartaToday } from '../../models/dates';
import {
  bpOf,
  dayShort,
  dueOf,
  isEarly,
  nextStart,
  payAccounts,
  payoutOf,
  projectQueue,
  type Project,
} from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import { DateRow, PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { uuid } from '../../models/outbox';

function Box({
  tone,
  title,
  tag,
  children,
}: {
  tone: 'paper' | 'next' | 'in';
  title: string;
  tag?: string;
  children: ReactNode;
}) {
  const look = {
    paper: 'bg-raised text-ink border-ink',
    next: 'bg-violet text-on-violet border-on-violet border-dashed',
    in: 'bg-miku text-on-miku border-on-miku',
  }[tone];
  return (
    <section className={`mx-4 flex flex-col gap-2 rounded-md border-2 p-3 ${look}`}>
      <h3 className="flex items-center gap-2 text-[14px] tracking-wide">
        {title}
        {tag && <span className="bg-on-violet px-1.5 text-[12px] text-violet">{tag}</span>}
      </h3>
      {children}
    </section>
  );
}

function Line({ label, value, sum }: { label: ReactNode; value: string; sum?: boolean }) {
  return (
    <p
      className={`flex justify-between gap-2 tabular-nums ${sum ? 'border-t-2 border-current pt-1.5 text-[20px] font-bold' : 'text-[16px]'}`}
    >
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}

const JT = 1_000_000;

export function PaidSheet({
  p,
  open,
  onClose,
}: {
  p: Project;
  open: boolean;
  onClose: () => void;
}) {
  const r = p.current!;
  const money = (n: number) => formatMoney(n, p.currency);
  const short = (n: number) => money(n).replace(/^Rp/, '');
  const accounts = payAccounts(p.currency);
  // The share entry's id and this payout's ticket: once per sheet (models/project.ts paid).
  const [entryId] = useState(uuid);
  const [share, setShare] = useState<number | null>(r.expected);
  const [on, setOn] = useState(jakartaToday());
  const [into, setInto] = useState(p.paysIntoId);
  // Top up: none, or how much and from where. "Fill to" = the most this project ever held.
  const most = Math.max(...p.rounds.map(x => x.principal), r.principal);
  const [topPick, setTopPick] = useState<'none' | 'fill' | 'jt' | 'other'>('none');
  const [other, setOther] = useState<number | null>(null);
  const [topFrom, setTopFrom] = useState(p.paysIntoId);
  // Ends here with everything back, without asking for a withdraw first.
  const [allBack, setAllBack] = useState(false);
  const withdraw = r.withdrawal?.amount ?? 0;
  const stays = r.principal - Math.min(withdraw, r.principal);
  const topUp =
    topPick === 'fill'
      ? Math.max(0, most - stays)
      : topPick === 'jt'
        ? JT
        : topPick === 'other'
          ? (other ?? 0)
          : 0;
  const out = payoutOf({
    principal: r.principal,
    rateBp: bpOf(p.ratePct),
    mode: allBack ? 'FIXED' : p.mode,
    share: share ?? 0,
    withdraw: withdraw || undefined,
    topUp: topUp || undefined,
  });
  const intoName = accounts.find(a => a.id === into)?.name ?? 'your account';
  const pct = r.principal
    ? (((share ?? 0) / r.principal) * 100).toFixed(2).replace(/\.?0+$/, '')
    : '0';
  const error =
    share === null
      ? 'Enter the share'
      : on < r.startsOn
        ? 'That day is before this round started'
        : on > jakartaToday()
          ? "The payout day can't be after today"
          : topPick === 'other' && !other
            ? 'Enter the top up'
            : null;

  const starts = nextStart(on, r.dueOn);
  const early = isEarly(r, on);
  const daysEarly = daysBetween(on, r.dueOn);
  // A fixed project, or a withdraw of it all, ends anyway: nothing to choose.
  const canGoOn = p.mode === 'RECURRING' && withdraw < r.principal;

  const save = () => {
    if (error) return;
    projectQueue.paid(
      p,
      {
        id: entryId,
        paidOn: on,
        share: share ?? 0,
        paysIntoId: into,
        ...(allBack && { allBack }),
        topUp: out.topUp ? { amount: out.topUp, fromAccountId: topFrom } : null,
      },
      out,
    );
    onClose();
  };

  const chips: { key: typeof topPick; label: string }[] = [
    { key: 'none', label: 'No top up' },
    ...(most > stays ? [{ key: 'fill' as const, label: `Fill to ${short(most)}` }] : []),
    { key: 'jt', label: '+1jt' },
    { key: 'other', label: 'Other' },
  ];

  return (
    <Sheet open={open} onClose={onClose} title={`${early ? 'Paid early' : 'Paid'} · Round ${r.no}`}>
      <Group>
        <AmountField
          label="Share received"
          value={share}
          currency={p.currency}
          onChange={v => setShare(v)}
        />
        <DateRow label="Paid on" value={on} onChange={setOn} />
        <PickerRow
          label="Into"
          value={into}
          options={accounts.map(a => ({ value: a.id, label: a.name }))}
          onChange={v => v && setInto(v)}
        />
      </Group>
      <div className="flex flex-col gap-3 pb-2">
        <Box tone="paper" title={`① THIS ROUND · ${dayShort(r.startsOn)} → ${dayShort(on)}`}>
          {early && !error && (
            <p className="text-[15px]">
              Due {dayShort(r.dueOn)}, {daysEarly} day{daysEarly === 1 ? '' : 's'} early
            </p>
          )}
          <Line label="In project" value={short(r.principal)} />
          <Line label={`Share ${pct}%`} value={`+${short(share ?? 0)}`} />
        </Box>
        <Box
          tone="next"
          title={
            out.closes
              ? '② CLOSES'
              : `② NEXT ROUND · ${dayShort(starts)} → ${dayShort(dueOf(starts, p.roundDays))}`
          }
          tag={out.closes ? undefined : 'NEW'}
        >
          {canGoOn && (
            <div className="flex gap-1.5" role="radiogroup" aria-label="After this payout">
              {[false, true].map(all => (
                <button
                  key={String(all)}
                  type="button"
                  role="radio"
                  aria-checked={allBack === all}
                  onClick={() => setAllBack(all)}
                  className={`min-h-11 flex-1 rounded-sm border border-on-violet px-2 text-[15px] ${allBack === all ? 'bg-on-violet text-violet' : ''}`}
                >
                  {all ? 'All back' : 'Keep going'}
                </button>
              ))}
            </div>
          )}
          {out.closes ? (
            <p className="text-[15px]">
              {p.mode === 'FIXED' ? 'A fixed project ends here.' : 'All of it comes back.'}{' '}
              Everything goes to {intoName}.
            </p>
          ) : (
            <>
              <Line label="Stays in" value={short(stays)} />
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Top up">
                {chips.map(c => (
                  <button
                    key={c.key}
                    type="button"
                    role="radio"
                    aria-checked={topPick === c.key}
                    onClick={() => setTopPick(c.key)}
                    className={`rounded-sm border border-on-violet px-2 py-1 text-[14px] ${topPick === c.key ? 'bg-on-violet text-violet' : ''}`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {topPick === 'other' && (
                <div className="rounded-sm bg-raised text-ink">
                  <AmountField
                    label="Top up"
                    value={other}
                    currency={p.currency}
                    onChange={v => setOther(v)}
                  />
                </div>
              )}
              {out.topUp > 0 && (
                <>
                  <label className="flex items-center justify-between gap-2 text-[15px]">
                    Top up from
                    <select
                      className="bg-transparent text-right underline"
                      value={topFrom}
                      onChange={e => setTopFrom(e.target.value)}
                    >
                      {accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Line label="Top up" value={`+${short(out.topUp)}`} />
                  <Line label="NEW AMOUNT" value={short(out.next)} sum />
                </>
              )}
              <Line label="Expect" value={`~${short(out.nextExpected)}`} />
            </>
          )}
        </Box>
        <Box tone="in" title={`③ COMING TO ${intoName.toUpperCase()} · ${dayShort(on)}`}>
          <Line label="Share" value={short(share ?? 0)} />
          {out.back > 0 && (
            <Line label={out.closes ? 'Money back' : 'Withdraw'} value={short(out.back)} />
          )}
          {out.back > 0 && <Line label="TOTAL" value={short(out.total)} sum />}
        </Box>
      </div>
      <Block>
        <Button
          large
          rounded
          disabled={Boolean(error)}

          onClick={save}
        >
          {error ?? 'PAID'}
        </Button>
      </Block>
    </Sheet>
  );
}
