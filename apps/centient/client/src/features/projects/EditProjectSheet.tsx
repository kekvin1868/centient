// Edit terms (follow-up grill F1): the project's form without its money. A new % re-prices the open round's expected
// share; a new length moves its due day (start + length); the rest counts from the next payout. Only what changed is
// sent.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { persist } from '../../models/query';
import { projectApi, type Project } from '../../models/project';
import { Sheet } from '../../ui/Sheet';
import { ProjectFields, projectProblem, termsOf, type ProjectForm } from './ProjectFields';
import { useAccountOptions } from './useAccountOptions';

export function EditProjectSheet({
  p,
  look,
  open,
  onClose,
}: {
  p: Project;
  look: string;
  open: boolean;
  onClose: () => void;
}) {
  const [form, setForm] = useState<ProjectForm>({
    name: p.name,
    amount: p.balance,
    rate: String(p.ratePct),
    days: String(p.roundDays),
    started: p.startedOn,
    into: p.paysIntoId,
    mode: p.mode,
  });
  const accounts = useAccountOptions(p.currency);
  const { ratePct, roundDays } = termsOf(form);
  const name = form.name.trim() || p.name;
  const error =
    projectProblem(form, 'edit') ??
    (form.mode === 'FIXED' && p.current?.withdrawal ? 'Cancel the withdraw first' : null);

  const save = async () => {
    if (error) return;
    const json = {
      ...(name !== p.name && { name }),
      ...(ratePct !== p.ratePct && { ratePct }),
      ...(roundDays !== p.roundDays && { roundDays }),
      ...(form.mode !== p.mode && { mode: form.mode }),
      ...(form.into && form.into !== p.paysIntoId && { paysIntoId: form.into }),
    };
    if (!Object.keys(json).length || (await persist(() => projectApi.update(p.id, json))))
      onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Edit project">
      <ProjectFields
        form={form}
        onChange={setForm}
        kind="edit"
        auto={p.name}
        look={look}
        accounts={accounts}
        currency={p.currency}
      />
      <Block>
        <Button large rounded disabled={Boolean(error)} onClick={save}>
          {error ?? 'SAVE'}
        </Button>
      </Block>
    </Sheet>
  );
}
