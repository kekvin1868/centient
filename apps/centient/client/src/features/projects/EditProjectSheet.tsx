// Edit terms (follow-up grill F1): name, expected %, round length, Recurring / Fixed, pays into. A new % re-prices
// the open round's expected share; a new length moves its due day (start + length); the rest counts from the next
// payout. Only what changed is sent.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { persist } from '../../models/query';
import { payAccounts, projectApi, type Project } from '../../models/project';
import { InputRow, PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';

type Mode = 'RECURRING' | 'FIXED';

export function EditProjectSheet({
  p,
  open,
  onClose,
}: {
  p: Project;
  open: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(p.name);
  const [rate, setRate] = useState(String(p.ratePct));
  const [days, setDays] = useState(String(p.roundDays));
  const [mode, setMode] = useState<Mode>(p.mode);
  const [into, setInto] = useState<string | null>(p.paysIntoId);
  const pct = Number(rate.replace(',', '.'));
  const n = Number(days);
  const error = !name.trim()
    ? 'Name the project'
    : !rate || !(pct >= 0 && pct <= 100)
      ? 'Expected % from 0 to 100'
      : !(Number.isInteger(n) && n >= 1 && n <= 366)
        ? 'Round length: 1 to 366 days'
        : mode === 'FIXED' && p.current?.withdrawal
          ? 'Cancel the withdraw first (fixed pays it all back)'
          : null;

  const save = async () => {
    if (error) return;
    const json = {
      ...(name.trim() !== p.name && { name: name.trim() }),
      ...(pct !== p.ratePct && { ratePct: pct }),
      ...(n !== p.roundDays && { roundDays: n }),
      ...(mode !== p.mode && { mode }),
      ...(into && into !== p.paysIntoId && { paysIntoId: into }),
    };
    if (!Object.keys(json).length || (await persist(() => projectApi.update(p.id, json))))
      onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Edit project">
      <Group foot="A new % changes this round's expected share. A new length moves its due day.">
        <InputRow label="Name" value={name} onInput={setName} maxLength={60} />
        <InputRow label="Expected % a round" value={rate} onInput={setRate} inputMode="decimal" />
        <InputRow label="Round (days)" value={days} onInput={setDays} inputMode="numeric" />
        <PickerRow
          label="Pays into"
          value={into}
          options={payAccounts(p.currency).map(a => ({ value: a.id, label: a.name }))}
          onChange={setInto}
        />
      </Group>
      <Segmented
        label="Type"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'RECURRING', label: 'Recurring' },
          { value: 'FIXED', label: 'Fixed (one round)' },
        ]}
      />
      <Block>
        <Button
          large
          rounded
          disabled={Boolean(error)}
          className="!bg-pink !text-white"
          onClick={save}
        >
          {error ?? 'SAVE'}
        </Button>
      </Block>
    </Sheet>
  );
}
