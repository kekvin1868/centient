// Edit terms (follow-up grill F1): the project's form without its money. A new % re-prices the open round's expected
// share; a new length moves its due day (start + length); the rest counts from the next payout. Only what changed is
// sent. The button says SAVING… while it runs; a toast says how it ended. Not saved = the sheet stays with what was typed.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import { errorText } from '../../lib/run';
import { catalog } from '../../lib/state';
import { persist } from '../../models/query';
import { projectApi, type Project } from '../../models/project';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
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
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const saving = state === 'saving';
  const shown = useAccountOptions(p.currency);
  // Its own account stays in the list while hidden: "Pick one" would say the project has none.
  const own = catalog.value.accounts.find(a => a.id === p.paysIntoId && a.archived_at);
  const accounts = own
    ? [...shown, { value: own.id, label: `${own.name} (hidden)`, kind: own.kind }]
    : shown;
  const { ratePct, roundDays } = termsOf(form);
  const name = form.name.trim() || p.name;
  const error =
    projectProblem(form, 'edit') ??
    (form.mode === 'FIXED' && p.current?.withdrawal ? 'Cancel the withdraw first' : null);

  const save = async () => {
    if (error || saving) return;
    const json = {
      ...(name !== p.name && { name }),
      ...(ratePct !== p.ratePct && { ratePct }),
      ...(roundDays !== p.roundDays && { roundDays }),
      ...(form.mode !== p.mode && { mode: form.mode }),
      ...(form.into && form.into !== p.paysIntoId && { paysIntoId: form.into }),
    };
    if (!Object.keys(json).length) {
      onClose();
      return showToast('Nothing changed');
    }
    setState('saving');
    const ok = await persist(
      () => projectApi.update(p.id, json),
      undefined,
      e => showToast(`Not saved. ${errorText(e)}`, { ms: 5000 }),
    );
    if (!ok) return setState('failed');
    onClose();
    showToast('Saved');
  };

  return (
    <Sheet open={open} onClose={onClose} title="Edit project">
      <div inert={saving}>
        <ProjectFields
          form={form}
          onChange={f => {
            setForm(f);
            setState('idle');
          }}
          kind="edit"
          auto={p.name}
          look={look}
          accounts={accounts}
          currency={p.currency}
        />
      </div>
      <Block>
        <Button
          large
          rounded
          disabled={Boolean(error) || saving}
          onClick={save}
          className={saving ? 'saving' : ''}
        >
          {error ?? { idle: 'SAVE', saving: 'SAVING…', failed: 'TRY AGAIN' }[state]}
        </Button>
      </Block>
    </Sheet>
  );
}
