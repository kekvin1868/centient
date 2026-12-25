// A project already running, with the Projects tab's own form. Nothing leaves an account: the balances typed in here
// are today's, so that money is gone from them already. New money goes in later, from the Projects tab.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { Sheet } from '../../../ui/Sheet';
import {
  emptyProject,
  ProjectFields,
  projectProblem,
  termsOf,
  type ProjectForm,
} from '../../projects/ProjectFields';
import { lookAt } from '../../../models/project';
import {
  accountBalance,
  isProject,
  NAME_MAX,
  payable,
  paysInto,
  type AccountDraft,
  type Draft,
  type ProjectDraft,
} from '../model/draft';

export function ProjectSheet({
  draft,
  account: a,
  onSave,
  onClose,
}: {
  draft: Draft;
  account: AccountDraft;
  onSave: (p: ProjectDraft & { name: string; amount: number }) => void;
  onClose: () => void;
}) {
  const accounts = payable(draft);
  // Shares usually land in a bank account: the first one, else the first account.
  const into = (paysInto(draft, a) ?? accounts.find(x => x.kind === 'BANK') ?? accounts[0])?.key;
  const p = a.project;
  const [form, setForm] = useState<ProjectForm>({
    ...emptyProject(into ?? null),
    ...(p && {
      amount: accountBalance(a),
      rate: String(p.ratePct),
      days: String(p.roundDays),
      started: p.startedOn,
      mode: p.mode,
    }),
  });
  const [open, setOpen] = useState(true);
  const error = projectProblem(form, 'running');
  const save = () => {
    if (error) return;
    onSave({
      name: form.name.trim() || a.name,
      amount: form.amount!,
      ...termsOf(form),
      startedOn: form.started,
      mode: form.mode,
      into: form.into!,
    });
    setOpen(false);
  };
  return (
    <Sheet open={open} onClose={() => setOpen(false)} onClosed={onClose} title={a.name}>
      <ProjectFields
        form={form}
        onChange={setForm}
        kind="running"
        auto={a.name}
        look={lookAt(draft.filter(isProject).findIndex(x => x.key === a.key))}
        accounts={accounts.map(x => ({
          value: x.key,
          label: x.name,
          kind: x.kind,
          balance: accountBalance(x) ?? 0,
        }))}
        currency="IDR"
        nameMax={NAME_MAX}
      />
      <Block>
        <Button large rounded disabled={Boolean(error)} onClick={save}>
          {error ?? 'SET PROJECT'}
        </Button>
      </Block>
    </Sheet>
  );
}
