// New project (UI round U3): asks first whether the money is new or already in the project, then one form for
// that case. New money moves from one of your accounts on the start day; already running = no transfer (the
// money left your bank before), you type when the current round started.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { payAccounts, projectQueue } from '../../models/project';
import { PickerRow } from '../../ui/Fields';
import { Sheet } from '../../ui/Sheet';
import { uuid } from '../../models/outbox';
import { emptyProject, ProjectFields, projectProblem, termsOf } from './ProjectFields';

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
  const [id] = useState(uuid);
  // Shares usually land in a bank account: the first one, else the first account.
  const first = (accounts.find(a => a.kind === 'BANK') ?? accounts[0])?.id ?? null;
  const [running, setRunning] = useState<boolean | null>(null);
  const [form, setForm] = useState(emptyProject('', first));
  const [from, setFrom] = useState<string | null>(first);
  const currency = accounts.find(a => a.id === form.into)?.currency_code ?? 'IDR';
  const error = projectProblem(form) ?? (!running && !from ? 'Pick where the money is from' : null);

  const save = () => {
    if (error) return;
    projectQueue.create(
      {
        id,
        name: form.name.trim(),
        amount: form.amount!,
        fromAccountId: running ? null : from,
        ...termsOf(form),
        mode: form.mode,
        paysIntoId: form.into!,
        startedOn: form.started,
      },
      currency,
    );
    onClose();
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
          <ProjectFields
            form={form}
            onChange={setForm}
            running={running}
            accounts={options}
            currency={currency}
          >
            {!running && (
              <PickerRow label="Money from" value={from} options={options} onChange={setFrom} />
            )}
          </ProjectFields>
          <Block>
            <Button
              large
              rounded
              disabled={Boolean(error)}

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
