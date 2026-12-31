// PAID (UI round U4 + U-T): ends the open round. Three boxes in order, each its own colour, none a button's:
// ① THIS ROUND (paper: money in it, the share, editable), ② NEXT ROUND (violet, the new plan: what stays in, a top
// up, the new expected share; or CLOSES), ③ COMING TO <account> (teal: share + money back = TOTAL).
// Opened from a project's card, or for money that already came in (`money`, "From a project"): then the day, the
// account and the share are filled in from it, and the title names the project.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { jakartaToday } from '../../models/dates';
import {
  dayShort,
  isEarly,
  payAccounts,
  paysInto,
  payoutTag,
  projectQueue,
  type ShownProject,
} from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import { DateRow, PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { Tag } from '../../ui/Tag';
import { Box, Line, NextRound, short } from './NextRound';
import { blankPay, paidRow, workOut, type Money, type PaidRow } from './payout';

/** The way back from a payout to the list of projects. */
export const BackLink = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-11 px-4 text-left text-[15px] text-primary underline decoration-dotted underline-offset-4"
  >
    ‹ {label}
  </button>
);

export function PaidSheet({
  p,
  open,
  onClose,
  money,
  onBack,
  onPaid,
}: {
  p: ShownProject;
  open: boolean;
  onClose: () => void;
  /** The money that came in, when this payout is made from it. */
  money?: Money;
  /** Pick another project for that money. */
  onBack?: () => void;
  /** Saves it and closes the dialog; without it, PAID waits in the outbox like any change made on the phone. */
  onPaid?: (row: PaidRow) => void;
}) {
  const r = p.current!;
  const cash = (n: number) => short(n, p.currency);
  const accounts = payAccounts(p.currency);
  const arrived = money?.amount ?? null;
  const [on, setOn] = useState(money?.on ?? jakartaToday());
  const [into, setInto] = useState(money?.accountId ?? paysInto(p));
  const [pay, setPay] = useState(() => blankPay(into));
  const change = (c: Partial<typeof pay>) => setPay(old => ({ ...old, ...c }));
  const out = workOut(p, pay, on, arrived);
  const share = out.share ?? 0;
  const intoName = accounts.find(a => a.id === into)?.name ?? 'your account';
  const pct = r.principal ? ((share / r.principal) * 100).toFixed(2).replace(/\.?0+$/, '') : '0';
  const when = payoutTag(r, on);
  const off = arrived === null ? 0 : arrived - out.total;

  const save = () => {
    if (out.error) return;
    const row = paidRow(p, pay, out, on, into);
    if (onPaid) return onPaid(row);
    projectQueue.paid(p, row.json, out);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={[isEarly(r, on) ? 'Paid early' : 'Paid', money && p.name, `Round ${r.no}`]
        .filter(Boolean)
        .join(' · ')}
    >
      {onBack && <BackLink label="Other project" onClick={onBack} />}
      <Group>
        <AmountField
          label="Share received"
          value={out.share}
          currency={p.currency}
          onChange={v => change({ share: v })}
        />
        <DateRow label="Paid on" value={on} onChange={setOn} />
        <PickerRow
          label="Into"
          value={into}
          options={accounts.map(a => ({ value: a.id, label: a.name }))}
          onChange={v => v && setInto(v)}
        />
      </Group>
      <div className="flex flex-col gap-3 px-4 pb-2">
        <Box tone="paper" title="① THIS ROUND" days={`${dayShort(r.startsOn)} → ${dayShort(on)}`}>
          {!out.error && (
            <p className="flex items-center gap-2 text-[15px]">
              <Tag tone={when.tone}>{when.text}</Tag> Due {dayShort(r.dueOn)}
            </p>
          )}
          <Line label="In project" value={cash(r.principal)} />
          <Line label={`Share ${pct}%`} value={`+${cash(share)}`} />
        </Box>
        <NextRound p={p} pay={pay} out={out} into={intoName} onChange={change} />
        <Box tone="in" title={`③ COMING TO ${intoName.toUpperCase()}`} days={dayShort(on)}>
          <Line label="Share" value={cash(share)} />
          {out.back > 0 && (
            <>
              <Line label={out.closes ? 'Money back' : 'Withdraw'} value={cash(out.back)} />
              <Line label="TOTAL" value={cash(out.total)} sum />
            </>
          )}
          {off !== 0 && (
            <p className="flex items-center justify-between gap-2 text-[15px]" role="status">
              <span className="tabular-nums">Arrived {cash(arrived!)}</span>
              <Tag tone={off > 0 ? 'warn' : 'bad'}>
                {cash(Math.abs(off))} {off > 0 ? 'left' : 'over'}
              </Tag>
            </p>
          )}
        </Box>
      </div>
      <Block>
        <Button large rounded disabled={Boolean(out.error)} onClick={save}>
          {out.error ?? 'PAID'}
        </Button>
      </Block>
    </Sheet>
  );
}
