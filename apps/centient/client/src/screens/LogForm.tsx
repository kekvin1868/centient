// The full entry form (features/entries) with a Received entry's second question: "Normal income" or "From a project"
// (features/projects). A project's payout is ticked and marked PAID there instead of being logged as income. Asked only
// while a running project could have paid into that account. Home downloads this when idle, or the first time it opens.
import { useState } from 'react';
import type { LogFormProps } from '../features/entries/LogBox';
import type { Form } from '../features/entries/form';
import { LogSheet } from '../features/entries/LogSheet';
import {
  PayTicked,
  PickFoot,
  PickList,
  usePicked,
  type Running,
} from '../features/projects/FromProject';
import { paidToast, type Money, type PaidRow } from '../features/projects/payout';
import { catalog } from '../lib/state';
import { payAccounts, projectQueue, runningOn, useProjects } from '../models/project';
import { Segmented } from '../ui/Segmented';
import { showToast } from '../ui/Toast';

const FROM = [
  { value: 'income', label: 'Normal income' },
  { value: 'project', label: 'From a project' },
] as const;

export function LogForm({ open, item, onClose, onSave, onPaid }: LogFormProps) {
  const { data } = useProjects();
  const picked = usePicked();
  const [from, setFrom] = useState<(typeof FROM)[number]['value']>('income');
  const [paying, setPaying] = useState<{ list: Running[]; money: Money } | null>(null);

  /** The projects a Received entry could be from: none when its account is a card, or nothing runs. */
  const listFor = (accountId: string | null, on: string) => {
    if (accountId && !payAccounts().some(a => a.id === accountId)) return [];
    const account = catalog.value.accounts.find(a => a.id === accountId);
    return runningOn(data?.items ?? [], account?.currency_code ?? 'IDR', on);
  };
  const income = (form: Form) => {
    const list = listFor(form.accountId, form.date);
    if (!list.length) return null;
    return {
      choice: (
        <div className="-mt-1">
          <Segmented
            label="What kind of money"
            value={from}
            options={[...FROM]}
            onChange={setFrom}
          />
        </div>
      ),
      instead:
        from === 'project'
          ? {
              body: <PickList list={list} on={form.date} picked={picked} />,
              foot: (
                <PickFoot
                  list={list}
                  on={form.date}
                  picked={picked}
                  // An amount typed first is the total to reach, into the account it was typed for. Without one the
                  // account is only where the form happened to start, so the project's own is used.
                  onNext={() =>
                    setPaying({
                      list,
                      money: {
                        amount: form.amount,
                        on: form.date,
                        accountId: form.amount === null ? null : form.accountId,
                      },
                    })
                  }
                />
              ),
            }
          : undefined,
    };
  };
  const save = (rows: PaidRow[]) => {
    for (const r of rows) projectQueue.paid(r.p, r.json, r.out);
    setPaying(null);
    showToast(paidToast(rows));
    if (item) onPaid(item);
  };

  return (
    <>
      <LogSheet
        item={item}
        open={open && !paying}
        onClose={onClose}
        onSave={onSave}
        income={income}
      />
      {paying && (
        <PayTicked
          {...paying}
          picked={picked}
          onBack={() => setPaying(null)}
          onClose={() => setPaying(null)}
          onPaid={save}
        />
      )}
    </>
  );
}
