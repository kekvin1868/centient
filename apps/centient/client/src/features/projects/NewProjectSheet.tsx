// New project, two steps. First a picture question: is the money new (it leaves one of your accounts) or already in
// the project (nothing moves: it left your bank before)? Then the form for that case, with a way back.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { catalog } from '../../lib/state';
import { uuid } from '../../models/outbox';
import { lookAt, nextProjectName, projectQueue, useProjects } from '../../models/project';
import { Sheet } from '../../ui/Sheet';
import { AccountPick } from '../accounts/AccountTile';
import { Plant, type Stage } from './Plant';
import { emptyProject, ProjectFields, projectProblem, termsOf } from './ProjectFields';
import { useAccountOptions } from './useAccountOptions';

function Choice({
  look,
  stage,
  title,
  sub,
  onPick,
}: {
  look: string;
  stage: Stage;
  title: string;
  sub: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={`${look} panel halftone relative mx-4 flex items-center gap-4 rounded-md bg-[var(--proj)] p-3 text-left text-on-violet active:translate-y-[2px] active:shadow-none`}
    >
      <Plant stage={stage} size={72} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <b className="text-[20px] font-bold leading-tight">{title}</b>
        <span className="text-[15px]">{sub}</span>
      </span>
      <span aria-hidden="true" className="text-[20px]">
        ▸
      </span>
    </button>
  );
}

export function NewProjectSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const options = useAccountOptions();
  const projects = useProjects().data?.items ?? [];
  const look = lookAt(projects.length);
  const auto = nextProjectName(
    projects.map(p => p.name),
    [...projects, ...catalog.value.accounts].map(x => x.name),
  );
  // The new account's id, made once per sheet: a double tap or a retry is one project.
  const [id] = useState(uuid);
  // Shares usually land in a bank account: the first one, else the first account.
  const first = (options.find(a => a.kind === 'BANK') ?? options[0])?.value ?? null;
  const [kind, setKind] = useState<'new' | 'running' | null>(null);
  const [form, setForm] = useState(emptyProject(first));
  const [from, setFrom] = useState<string | null>(first);
  const currency = options.find(a => a.value === form.into)?.currency ?? 'IDR';
  const source = kind === 'new' ? options.find(a => a.value === from) : undefined;
  const sameMoney = !source || source.currency === currency;
  // The account it comes from counts down while the amount is typed, on both tiles when it is also the one paid into.
  const accounts = options.map(a =>
    a === source && sameMoney ? { ...a, change: -(form.amount ?? 0) } : a,
  );
  const error =
    projectProblem(form) ??
    (kind === 'new' && !source ? 'Pick the account' : null) ??
    (sameMoney ? null : 'Pick the same currency');

  const save = () => {
    if (error) return;
    projectQueue.create(
      {
        id,
        name: form.name.trim() || auto,
        amount: form.amount!,
        fromAccountId: kind === 'new' ? from : null,
        ...termsOf(form),
        mode: form.mode,
        paysIntoId: form.into!,
        startedOn: form.started,
      },
      currency,
    );
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="New project">
      {kind === null ? (
        <div className="flex flex-col gap-3 pb-2 pt-4">
          <Choice
            look="proj-4"
            stage="seed"
            title="NEW MONEY"
            sub="Take it from an account"
            onPick={() => setKind('new')}
          />
          <Choice
            look="proj-2"
            stage="bush"
            title="ALREADY RUNNING"
            sub="It's in there already"
            onPick={() => setKind('running')}
          />
        </div>
      ) : (
        <>
          <button
            type="button"
            className="ml-4 min-h-11 pr-6 text-[15px] active:opacity-60"
            aria-label="Back"
            onClick={() => setKind(null)}
          >
            ‹ {kind === 'new' ? 'New money' : 'Already running'}
          </button>
          <div className="-mt-4">
            <ProjectFields
              form={form}
              onChange={setForm}
              kind={kind}
              auto={auto}
              look={look}
              accounts={accounts}
              currency={currency}
            >
              {kind === 'new' && (
                <AccountPick
                  label="Money from"
                  value={from}
                  options={accounts}
                  onChange={setFrom}
                />
              )}
            </ProjectFields>
          </div>
          <Block>
            <Button large rounded disabled={Boolean(error)} onClick={save}>
              {error ?? 'ADD PROJECT'}
            </Button>
          </Block>
        </>
      )}
    </Sheet>
  );
}
