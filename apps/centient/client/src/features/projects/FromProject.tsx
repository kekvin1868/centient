// "From a project": money that came in is the payout of one project, or of several paid by one transfer. Tick the
// projects (PickList + PickFoot), then PAID: one ticked = the PAID dialog, several = a row each, and the shares have to
// add up to what arrived. The screens decide where it is saved (screens/Inbox with the card, screens/LogForm by hand).
import { Button } from 'konsta/react';
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { monthDay } from '../../models/dates';
import { payAccounts, payoutTag, paysInto, type ShownProject } from '../../models/project';
import { DateRow, PickerRow } from '../../ui/Fields';
import { keyStyle } from '../../ui/Key';
import { Group } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { Tag } from '../../ui/Tag';
import { useSumInput } from '../../ui/useSumInput';
import { NextRound, short } from './NextRound';
import { BackLink, PaidSheet } from './PaidSheet';
import {
  blankPay,
  paidRow,
  workOut,
  type Money,
  type PaidRow,
  type Pay,
  type Work,
} from './payout';
import { Plant, stageOf } from './Plant';

/** A project to tick, with its colour (models/project `runningOn`). */
export type Running = { p: ShownProject; look: string };

const untouched = (p: ShownProject) => blankPay(paysInto(p));

/** Which projects are ticked, and what was typed for each: kept while you go back to change the ticks. */
export function usePicked() {
  const [ticked, setTicked] = useState<string[]>([]);
  const [pays, setPays] = useState<Record<string, Pay>>({});
  return {
    ticked,
    pays,
    tick(p: ShownProject) {
      setTicked(t => (t.includes(p.id) ? t.filter(id => id !== p.id) : [...t, p.id]));
      setPays(all => ({ ...all, [p.id]: untouched(p) })); // ticked again starts over
    },
    change: (id: string, c: Partial<Pay>) =>
      setPays(all => ({ ...all, [id]: { ...all[id], ...c } })),
  };
}
type Picked = ReturnType<typeof usePicked>;

/** A pixel checkbox in the row's own ink. */
const Check = ({ on }: { on: boolean }) => (
  <svg
    viewBox="0 0 10 10"
    width="26"
    height="26"
    shapeRendering="crispEdges"
    aria-hidden="true"
    className="shrink-0"
  >
    <path d="M0 0h10v10h-10z" fill={on ? 'currentColor' : 'var(--ink)'} />
    <path d="M1 1h8v8h-8z" fill={on ? 'var(--proj)' : 'var(--raised)'} />
    {on && (
      <path
        d="M7 2h1v1h-1zM6 3h2v1h-2zM5 4h2v1h-2zM2 5h1v1h-1zM4 5h2v1h-2zM2 6h3v1h-3zM3 7h1v1h-1z"
        fill="currentColor"
      />
    )}
  </svg>
);

/** The running projects to tick, late ones first. A ticked one fills with its own colour. */
export function PickList({ list, on, picked }: { list: Running[]; on: string; picked: Picked }) {
  return (
    <ul className="flex flex-col gap-2 px-4 pb-4 pt-1" aria-label="Running projects">
      {list.map(({ p, look }) => {
        const ticked = picked.ticked.includes(p.id);
        const when = payoutTag(p.current!, on);
        const out = workOut(p, untouched(p), on);
        const cash = (n: number) => short(n, p.currency);
        return (
          <li key={p.id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={ticked}
              onClick={() => picked.tick(p)}
              className={`${look} panel flex w-full items-center gap-2 rounded-md p-2.5 text-left active:translate-y-[2px] active:shadow-none ${ticked ? 'bg-[var(--proj)] text-on-violet' : 'bg-raised'}`}
            >
              <Check on={ticked} />
              <Plant stage={stageOf(p)} size={24} />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                <b className="w-full break-words text-[17px] font-bold leading-tight">{p.name}</b>
                <span className="flex w-full flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
                  <Tag tone={when.tone}>{when.text}</Tag>
                  <b
                    className={`ml-auto whitespace-nowrap text-[17px] font-bold tabular-nums ${ticked ? '' : 'text-gain'}`}
                  >
                    ~{cash(p.current!.expected)}
                  </b>
                </span>
                {out.back > 0 && (
                  <span className={`text-[14px] ${ticked ? '' : 'text-muted'}`}>
                    +{cash(out.back)} back{out.closes ? ', it ends' : ''}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Under the list: what the ticked ones should pay together, and Next. */
export function PickFoot({
  list,
  on,
  picked,
  onNext,
}: {
  list: Running[];
  on: string;
  picked: Picked;
  onNext: () => void;
}) {
  const ticked = list.filter(x => picked.ticked.includes(x.p.id));
  const sum = ticked.reduce((n, { p }) => n + workOut(p, untouched(p), on).total, 0);
  return (
    <>
      <p
        className="mb-2.5 flex items-baseline justify-between gap-2 text-[15px]"
        aria-live="polite"
      >
        <span>
          {ticked.length ? `${ticked.length} ticked, should pay` : 'Tick every project it is from'}
        </span>
        {ticked.length > 0 && (
          <b className="text-[17px] font-bold tabular-nums">
            ~{formatMoney(sum, ticked[0].p.currency)}
          </b>
        )}
      </p>
      <Button large rounded disabled={!ticked.length} onClick={onNext}>
        {ticked.length ? 'Next' : 'Tick a project'}
      </Button>
    </>
  );
}

/** "Arrived 8 Jan, BCA +Rp640.000". */
export function Arrived({ money, currency }: { money: Money; currency: string }) {
  const account = payAccounts(currency).find(a => a.id === money.accountId)?.name;
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 pb-1 pt-3.5 text-[15px] text-muted">
      <span>
        Arrived {monthDay(money.on)}
        {account && `, ${account}`}
      </span>
      <b className="text-[24px] font-bold tabular-nums text-gain">
        +{formatMoney(money.amount ?? 0, currency)}
      </b>
    </p>
  );
}

/** One project of several: its share, what comes back with it, and what happens next (folded). */
function ShareRow({
  p,
  look,
  pay,
  out,
  on,
  into,
  left,
  open,
  onOpen,
  onChange,
}: Running & {
  pay: Pay;
  out: Work;
  on: string;
  into: string;
  /** Of the money that arrived, still without a project; below 0 = too much given out. */
  left: number;
  open: boolean;
  onOpen: () => void;
  onChange: (c: Partial<Pay>) => void;
}) {
  const cash = (n: number) => short(n, p.currency);
  const when = payoutTag(p.current!, on);
  const share = out.share ?? 0;
  const { input, below, least } = useSumInput(
    out.share,
    p.currency,
    v => onChange({ share: v }),
    true,
  );
  return (
    <li className={`${look} panel flex flex-col gap-2 rounded-md bg-raised px-3 pb-2 pt-3`}>
      <b className="flex items-start gap-2 text-[17px] font-bold leading-tight">
        <i
          aria-hidden="true"
          className="mt-[2px] h-4 w-4 shrink-0 border border-on-violet bg-[var(--proj)]"
        />
        <span className="min-w-0 break-words">{p.name}</span>
      </b>
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone={when.tone}>{when.text}</Tag>
        <label
          // Wider for a long sum, then on its own line.
          style={{ flexBasis: Math.max(150, least + 48), maxWidth: Math.max(150, least + 48) }}
          className="ml-auto flex h-12 min-w-0 items-center gap-1 rounded-sm border-2 border-ink bg-ios-light-surface px-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary dark:bg-ios-dark-surface"
        >
          <span className="text-[14px] text-muted">{p.currency === 'IDR' ? 'Rp' : p.currency}</span>
          <input
            {...input}
            aria-label={`Share from ${p.name}`}
            placeholder="0"
            className="num w-full min-w-0 bg-transparent text-right text-[calc(19px*var(--fit,1))] font-bold outline-none"
          />
        </label>
      </div>
      {below}
      {out.back > 0 && (
        <p className="flex justify-between gap-2 text-[15px]">
          <span>Money back, {out.closes ? 'it ends' : 'you asked'}</span>
          <b className="font-bold tabular-nums">+{cash(out.back)}</b>
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={onOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left text-[14px]"
        >
          <span
            aria-hidden="true"
            className={`text-[12px] transition-transform ${open ? 'rotate-90' : ''}`}
          >
            ▶
          </span>
          <span className="min-w-0">
            <span className="whitespace-nowrap">
              {out.closes ? 'Closes' : `Next ${monthDay(out.from)} → ${monthDay(out.to)}`}
            </span>
            {out.topUp > 0 && <b className="block font-bold">Top up {cash(out.topUp)}</b>}
          </span>
        </button>
        {left !== 0 && share + left >= 0 && (
          <button
            type="button"
            onClick={() => onChange({ share: share + left })}
            aria-label={
              left > 0
                ? `Give ${p.name} the ${cash(left)} left`
                : `Take the ${cash(-left)} too much off ${p.name}`
            }
            className={`${keyStyle()} min-h-11 shrink-0 tabular-nums`}
          >
            {left > 0 ? '+' : '−'}
            {cash(Math.abs(left))}
          </button>
        )}
      </div>
      {open && <NextRound p={p} pay={pay} out={out} into={into} onChange={onChange} untitled />}
    </li>
  );
}

/** Where the money went so far: a block per project in its colour; what is left stays empty, too much is red. */
function Meter({
  rows,
  arrived,
}: {
  rows: { look: string; id: string; total: number }[];
  arrived: number;
}) {
  const sum = rows.reduce((n, r) => n + r.total, 0);
  const full = Math.max(sum, arrived);
  const wide = (n: number) => ({ width: `${(n / full) * 100}%` });
  let left = arrived;
  return (
    <div className="flex h-5 border-2 border-ink bg-raised" aria-hidden="true">
      {rows.map(r => {
        const fits = Math.min(r.total, left);
        left -= fits;
        return (
          fits > 0 && (
            <i
              key={r.id}
              className={`${r.look} border-r-2 border-on-violet bg-[var(--proj)] transition-[width] duration-200 last:border-r-0`}
              style={wide(fits)}
            />
          )
        );
      })}
      {sum > arrived && (
        <i className="bg-bad transition-[width] duration-200" style={wide(sum - arrived)} />
      )}
    </div>
  );
}

/** Several projects in one transfer: a row each. PAID waits until the shares add up to what arrived. */
function PaidMany({
  list,
  money,
  picked,
  onBack,
  onClose,
  onPaid,
}: {
  list: Running[];
  money: Money;
  picked: Picked;
  onBack: () => void;
  onClose: () => void;
  onPaid: (rows: PaidRow[]) => void;
}) {
  const { currency } = list[0].p;
  const cash = (n: number) => short(n, currency);
  const accounts = payAccounts(currency);
  const [on, setOn] = useState(money.on);
  const [into, setInto] = useState(paysInto(list[0].p, money.accountId));
  const [open, setOpen] = useState<string | null>(null);
  const intoName = accounts.find(a => a.id === into)?.name ?? 'your account';
  const arrived = money.amount;
  const rows = list.map(x => {
    const pay = picked.pays[x.p.id];
    return { ...x, id: x.p.id, pay, out: workOut(x.p, pay, on) };
  });
  const sum = rows.reduce((n, r) => n + r.out.total, 0);
  const left = arrived === null ? 0 : arrived - sum;
  const wrong = rows.find(r => r.out.error);
  // Off a card the day and the account are known, so they sit under the shares; typed by hand they come first.
  const when = (
    <Group>
      <DateRow label="Paid on" value={on} onChange={setOn} />
      <PickerRow
        label="Into"
        value={into}
        options={accounts.map(a => ({ value: a.id, label: a.name }))}
        onChange={v => v && setInto(v)}
      />
    </Group>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Paid · ${list.length} projects`}
      foot={
        <>
          {arrived !== null && (
            <Meter
              rows={rows.map(r => ({ look: r.look, id: r.id, total: r.out.total }))}
              arrived={arrived}
            />
          )}
          <p
            className="mb-2.5 mt-2 flex items-center justify-between gap-2 text-[15px]"
            aria-live="polite"
          >
            {arrived === null ? (
              <>
                <span>Together</span>
                <b className="text-[19px] font-bold tabular-nums">{formatMoney(sum, currency)}</b>
              </>
            ) : (
              <>
                <span className="text-[14px] tabular-nums">
                  <b className="font-bold">{cash(sum)}</b> of {cash(arrived)}
                </span>
                {left ? (
                  <Tag tone={left < 0 ? 'bad' : 'warn'}>
                    {cash(Math.abs(left))} {left < 0 ? 'over' : 'left'}
                  </Tag>
                ) : (
                  <Tag tone="ok">Adds up ✓</Tag>
                )}
              </>
            )}
          </p>
          <Button
            large
            rounded
            disabled={Boolean(wrong) || left !== 0}
            onClick={() => onPaid(rows.map(r => paidRow(r.p, r.pay, r.out, on, into)))}
          >
            {wrong?.out.error
              ? wrong.pay.share === null
                ? 'Enter every share'
                : wrong.out.error
              : 'PAID'}
          </Button>
        </>
      }
    >
      {arrived !== null && <Arrived money={money} currency={currency} />}
      <BackLink label="Change projects" onClick={onBack} />
      {arrived === null && when}
      <ul className="flex flex-col gap-2.5 px-4 pb-4" aria-label="Share per project">
        {rows.map(r => (
          <ShareRow
            key={r.id}
            p={r.p}
            look={r.look}
            pay={r.pay}
            out={r.out}
            on={on}
            into={intoName}
            left={left}
            open={open === r.id}
            onOpen={() => setOpen(o => (o === r.id ? null : r.id))}
            onChange={c => picked.change(r.id, c)}
          />
        ))}
      </ul>
      {arrived !== null && when}
    </Sheet>
  );
}

/** After Next: the PAID dialog for the one ticked project, or the rows for several. */
export function PayTicked({
  list,
  money,
  picked,
  onBack,
  onClose,
  onPaid,
}: {
  list: Running[];
  money: Money;
  picked: Picked;
  onBack: () => void;
  onClose: () => void;
  onPaid: (rows: PaidRow[]) => void;
}) {
  // As ticked when it opened: PAID sends them on to their next round while the dialog is still leaving.
  const [ticked] = useState(() => list.filter(x => picked.ticked.includes(x.p.id)));
  if (ticked.length > 1)
    return (
      <PaidMany
        list={ticked}
        money={money}
        picked={picked}
        onBack={onBack}
        onClose={onClose}
        onPaid={onPaid}
      />
    );
  return (
    <PaidSheet
      p={ticked[0].p}
      open
      onClose={onClose}
      money={money}
      onBack={onBack}
      onPaid={row => onPaid([row])}
    />
  );
}
