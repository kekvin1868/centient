// Add past round (grill Q10): a round paid before the project was added, typed in for the record. History only:
// no entry is logged (your bank balance already holds that share), so only the project's totals count it.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { addDays } from '../../models/dates';
import { persist } from '../../models/query';
import { projectApi, type Project } from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import { DateRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { uuid } from '../../models/outbox';

export function HistorySheet({
  p,
  open,
  onClose,
}: {
  p: Project;
  open: boolean;
  onClose: () => void;
}) {
  // The earliest round on record: a past round ends on or before it starts.
  const first = p.rounds[p.rounds.length - 1];
  const [paidOn, setPaidOn] = useState(first.startsOn);
  const [startsOn, setStartsOn] = useState(addDays(first.startsOn, -p.roundDays));
  const [share, setShare] = useState<number | null>(null);
  const [key] = useState(uuid);
  const error =
    share === null
      ? 'Enter the share'
      : startsOn > paidOn
        ? 'It starts after it was paid'
        : paidOn > first.startsOn
          ? 'It must end before the rounds on record'
          : null;
  const save = async () => {
    if (
      !error &&
      (await persist(() => projectApi.addHistory(p.id, { startsOn, paidOn, share: share! }, key)))
    )
      onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add past round">
      <p className="mx-4 mt-3 text-[14px] text-muted">
        For the record only: nothing is logged, your bank balance already has it.
      </p>
      <Group>
        <DateRow label="Started" value={startsOn} onChange={setStartsOn} />
        <DateRow label="Paid on" value={paidOn} onChange={setPaidOn} />
        <AmountField
          label="Share"
          value={share}
          currency={p.currency}
          onChange={v => setShare(v)}
        />
      </Group>
      <Block>
        <Button
          large
          rounded
          disabled={Boolean(error)}
          className="!bg-pink !text-white"
          onClick={save}
        >
          {error ?? 'ADD ROUND'}
        </Button>
      </Block>
    </Sheet>
  );
}
