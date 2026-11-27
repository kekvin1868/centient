// New project (UI round U3): asks first whether the money is new or already in the project, then one form for
// that case. New money moves from one of your accounts on the start day; already running = no transfer (the
// money left your bank before), you type when the current round started.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { dayWords, jakartaToday } from '../../models/dates';
import { persist } from '../../models/query';
import { bpOf, dueOf, expectedOf, payAccounts, projectApi } from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import { DateRow, InputRow, PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';

type Mode = 'RECURRING' | 'FIXED';

function Choice({ title, sub, onPick }: { title: string; sub: string; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="panel mx-4 flex flex-col gap-1 rounded-md bg-raised p-4 text-left active:bg-miku active:text-on-miku"
    >
      <span className="text-[18px]">{title}</span>
      <span className="text-[14px] text-muted">{sub}</span>
    </button>
  );
}

export function NewProjectSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accounts = payAccounts();
  // The new account's id, made once per sheet: a double tap or a retry is one project.
  const [id] = useState(() => crypto.randomUUID());
  // Shares usually land in a bank account: the first one, else the first account.
  const first = (accounts.find(a => a.kind === 'BANK') ?? accounts[0])?.id ?? null;
  const [running, setRunning] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [from, setFrom] = useState<string | null>(first);
  const [rate, setRate] = useState('');
  const [days, setDays] = useState('14');
  const [started, setStarted] = useState(jakartaToday());
  const [mode, setMode] = useState<Mode>('RECURRING');
  const [into, setInto] = useState<string | null>(first);

  const pct = Number(rate.replace(',', '.'));
  const n = Number(days);
  const currency = accounts.find(a => a.id === into)?.currency_code ?? 'IDR';
  const error = !name.trim()
    ? 'Name the project'
    : !amount
      ? 'Enter the amount'
      : !rate || !(pct >= 0 && pct <= 100)
        ? 'Enter the expected %'
        : !(Number.isInteger(n) && n >= 1 && n <= 366)
          ? 'Round length: 1 to 366 days'
          : !into || (!running && !from)
            ? 'Pick the accounts'
            : started > jakartaToday()
              ? "The start day can't be after today"
              : null;

  const save = async () => {
    if (error) return;
    const ok = await persist(() =>
      projectApi.create({
        id,
        name: name.trim(),
        amount: amount!,
        fromAccountId: running ? null : from,
        ratePct: pct,
        roundDays: n,
        mode,
        paysIntoId: into!,
        startedOn: started,
      }),
    );
    if (ok) onClose();
  };

  const options = accounts.map(a => ({ value: a.id, label: a.name }));
  return (
    <Sheet open={open} onClose={onClose} title="New project">
      {running === null ? (
        <div className="flex flex-col gap-3 py-4">
          <p className="mx-4 text-[15px]">Is the money already in the project?</p>
          <Choice
            title="NEW MONEY"
            sub="Moves from one of your accounts today"
            onPick={() => setRunning(false)}
          />
          <Choice
            title="ALREADY RUNNING"
            sub="Money left your bank before. No transfer. You type when this round started."
            onPick={() => setRunning(true)}
          />
        </div>
      ) : (
        <>
          <Group label={running ? 'Already running' : 'New money'}>
            <InputRow
              label="Name"
              value={name}
              onInput={setName}
              placeholder="Project 1"
              maxLength={60}
            />
            <AmountField
              label={running ? 'In the project now' : 'Amount'}
              value={amount}
              currency={currency}
              onChange={v => setAmount(v)}
            />
            {!running && (
              <PickerRow label="Money from" value={from} options={options} onChange={setFrom} />
            )}
            <InputRow
              label="Expected % a round"
              value={rate}
              onInput={setRate}
              placeholder="4"
              inputMode="decimal"
            />
            <InputRow label="Round (days)" value={days} onInput={setDays} inputMode="numeric" />
            <DateRow
              label={running ? 'This round started' : 'Starts'}
              value={started}
              onChange={setStarted}
            />
            <PickerRow label="Pays into" value={into} options={options} onChange={setInto} />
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
          {!error && (
            <p className="mx-4 text-[14px] text-muted">
              → due {dayWords(dueOf(started, n), { day: 'numeric', month: 'short' })} · expect ~
              {formatMoney(expectedOf(amount!, bpOf(pct)), currency)}
            </p>
          )}
          <Block>
            <Button
              large
              rounded
              disabled={Boolean(error)}
              className="!bg-pink !text-white"
              onClick={save}
            >
              {error ?? 'ADD PROJECT'}
            </Button>
          </Block>
        </>
      )}
    </Sheet>
  );
}
