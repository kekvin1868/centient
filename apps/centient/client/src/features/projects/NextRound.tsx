// The boxes of a payout (UI round U4), each its own colour, none a button's: `Box` and `Line`, and NEXT ROUND: keep
// going or all back, a top up (it lives only here, U-T), what the next round holds and pays.
import type { ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { dayShort, payAccounts, type Project } from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import type { Pay, Work } from './payout';

/** An amount without its "Rp", for lines where every number is money. */
export const short = (n: number, currency: string) => formatMoney(n, currency).replace(/^Rp/, '');

export function Box({
  tone,
  title,
  tag,
  days,
  children,
}: {
  tone: 'paper' | 'next' | 'in';
  title?: string;
  tag?: string;
  /** "8 JAN → 22 JAN": on the right, or whole on a line of its own when it doesn't fit. */
  days?: string;
  children: ReactNode;
}) {
  const look = {
    paper: 'bg-raised text-ink border-ink',
    next: 'bg-violet text-on-violet border-on-violet border-dashed',
    in: 'bg-miku text-on-miku border-on-miku',
  }[tone];
  return (
    <section className={`flex flex-col gap-2 rounded-md border-2 p-3 ${look}`}>
      {title && (
        <h3 className="flex flex-wrap items-center gap-x-2 text-[14px] tracking-wide">
          <span>{title}</span>
          {tag && <span className="bg-on-violet px-1.5 text-[12px] text-violet">{tag}</span>}
          {days && <span className="ml-auto whitespace-nowrap">{days}</span>}
        </h3>
      )}
      {children}
    </section>
  );
}

export function Line({ label, value, sum }: { label: ReactNode; value: string; sum?: boolean }) {
  return (
    <p
      className={`flex justify-between gap-2 tabular-nums ${sum ? 'border-t-2 border-current pt-1.5 text-[20px] font-bold' : 'text-[16px]'}`}
    >
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}

export function NextRound({
  p,
  pay,
  out,
  into,
  onChange,
  untitled,
}: {
  p: Project;
  pay: Pay;
  out: Work;
  /** The account the money goes to, by name. */
  into: string;
  onChange: (change: Partial<Pay>) => void;
  /** Inside a row that already says the next round's days. */
  untitled?: boolean;
}) {
  const money = (n: number) => short(n, p.currency);
  const accounts = payAccounts(p.currency);
  const chip = (picked: boolean) =>
    `min-h-11 rounded-sm border border-on-violet px-2.5 text-[15px] ${picked ? 'bg-on-violet text-violet' : ''}`;
  const chips: { key: Pay['top']; label: string }[] = [
    { key: 'none', label: 'No top up' },
    ...(out.most > out.stays
      ? [{ key: 'fill' as const, label: `Fill to ${money(out.most)}` }]
      : []),
    { key: 'jt', label: '+1jt' },
    { key: 'other', label: 'Other' },
  ];
  return (
    <Box
      tone="next"
      title={untitled ? undefined : out.closes ? '② CLOSES' : '② NEXT ROUND'}
      tag={out.closes ? undefined : 'NEW'}
      days={out.closes ? undefined : `${dayShort(out.from)} → ${dayShort(out.to)}`}
    >
      {out.canGoOn && (
        <div className="flex gap-1.5" role="radiogroup" aria-label="After this payout">
          {[false, true].map(all => (
            <button
              key={String(all)}
              type="button"
              role="radio"
              aria-checked={pay.allBack === all}
              onClick={() => onChange({ allBack: all })}
              className={`flex-1 ${chip(pay.allBack === all)}`}
            >
              {all ? 'All back' : 'Keep going'}
            </button>
          ))}
        </div>
      )}
      {out.closes ? (
        <p className="text-[15px]">
          {p.mode === 'FIXED' ? 'A fixed project ends here.' : 'All of it comes back.'} Everything
          goes to {into}.
        </p>
      ) : (
        <>
          <Line label="Stays in" value={money(out.stays)} />
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Top up">
            {chips.map(c => (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={pay.top === c.key}
                onClick={() => onChange({ top: c.key })}
                className={chip(pay.top === c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
          {pay.top === 'other' && (
            <div className="rounded-sm bg-raised text-ink">
              <AmountField
                label="Top up"
                value={pay.other}
                currency={p.currency}
                onChange={other => onChange({ other })}
              />
            </div>
          )}
          {out.topUp > 0 && (
            <>
              <label className="flex min-h-11 items-center justify-between gap-2 text-[15px]">
                Top up from
                <select
                  className="min-h-11 bg-transparent text-right underline"
                  value={pay.topFrom}
                  onChange={e => onChange({ topFrom: e.target.value })}
                >
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <Line label="Top up" value={`+${money(out.topUp)}`} />
              <Line label="NEW AMOUNT" value={money(out.next)} sum />
            </>
          )}
          <Line label="Expect" value={`~${money(out.nextExpected)}`} />
        </>
      )}
    </Box>
  );
}
