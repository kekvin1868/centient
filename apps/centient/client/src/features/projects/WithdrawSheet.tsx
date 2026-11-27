// Withdraw (UI round U5): ask part of the money back. It comes back at this round's end with the share (on the full
// amount, as the owner's operator pays it); All = the project closes then (U5b). Asked again = replaced.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { persist } from '../../models/query';
import { dayShort, projectApi, type Project } from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import { Group } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';

export function WithdrawSheet({
  p,
  open,
  onClose,
}: {
  p: Project;
  open: boolean;
  onClose: () => void;
}) {
  const r = p.current!;
  const half = Math.floor(r.principal / 2);
  const [pick, setPick] = useState<'half' | 'all' | 'other'>('half');
  const [other, setOther] = useState<number | null>(r.withdrawal?.amount ?? null);
  const amount = pick === 'half' ? half : pick === 'all' ? r.principal : (other ?? 0);
  const error = !amount
    ? 'Enter how much'
    : amount > r.principal
      ? 'More than the project holds'
      : null;

  const save = async () => {
    if (!error && (await persist(() => projectApi.withdraw(p.id, amount)))) onClose();
  };
  const cancel = async () => {
    if (await persist(() => projectApi.cancelWithdraw(p.id))) onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Withdraw">
      <p className="mx-4 mt-3 text-[15px]">
        Back on {dayShort(r.dueOn)} (this round's end), with the share on the full{' '}
        {formatMoney(r.principal, p.currency)}.
      </p>
      <div className="mx-4 my-3 flex gap-2" role="radiogroup" aria-label="How much">
        {(
          [
            ['half', 'Half'],
            ['all', 'All'],
            ['other', 'Other'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={pick === k}
            onClick={() => setPick(k)}
            className={`panel flex-1 rounded-sm py-2 text-[15px] ${pick === k ? 'bg-ink text-raised' : 'bg-raised'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {pick === 'other' && (
        <Group>
          <AmountField
            label="Withdraw"
            value={other}
            currency={p.currency}
            onChange={v => setOther(v)}
          />
        </Group>
      )}
      <p className="mx-4 text-[14px] text-muted">
        {pick === 'all' || amount >= r.principal
          ? 'All of it: the project closes at this round’s end.'
          : `Stays ${formatMoney(r.principal - amount, p.currency)} → back ${formatMoney(amount, p.currency)}`}
      </p>
      <Block>
        <Button
          large
          rounded
          disabled={Boolean(error)}
          className="!bg-pink !text-white"
          onClick={save}
        >
          {error ?? `REQUEST ${formatMoney(amount, p.currency)}`}
        </Button>
        {r.withdrawal && (
          <Button large rounded tonal className="mt-3" onClick={cancel}>
            Cancel the request
          </Button>
        )}
      </Block>
    </Sheet>
  );
}
