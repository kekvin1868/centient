// The terms of a project, asked the same way wherever one is added: the Projects tab (NewProjectSheet) and the first
// run. What is in it, the % a round, the round's length and start, where it pays, one round or rolling over.
import type { ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { jakartaToday, monthDay } from '../../models/dates';
import { bpOf, dueOf, expectedOf, type NewProject } from '../../models/project';
import { AmountField } from '../../ui/AmountField';
import { DateRow, InputRow, PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';

export type ProjectForm = {
  name: string;
  amount: number | null;
  /** As typed: "4" or "3,75". */
  rate: string;
  days: string;
  started: string;
  into: string | null;
  mode: NewProject['mode'];
};

export const emptyProject = (name: string, into: string | null): ProjectForm => ({
  name,
  amount: null,
  rate: '',
  days: '14',
  started: jakartaToday(),
  into,
  mode: 'RECURRING',
});

/** The typed terms as numbers. */
export const termsOf = (f: ProjectForm) => ({
  ratePct: Number(f.rate.replace(',', '.')),
  roundDays: Number(f.days),
});

/** What still has to be filled in, as the button's words; null when it can be saved. */
export function projectProblem(f: ProjectForm): string | null {
  const { ratePct, roundDays } = termsOf(f);
  if (!f.name.trim()) return 'Name the project';
  if (!f.amount) return 'Enter the amount';
  if (!f.rate || !(ratePct >= 0 && ratePct <= 100)) return 'Enter the expected %';
  if (!(Number.isInteger(roundDays) && roundDays >= 1 && roundDays <= 366))
    return 'Round length: 1 to 366 days';
  if (!f.into) return 'Pick where it pays';
  if (f.started > jakartaToday()) return "The start day can't be after today";
  return null;
}

export function ProjectFields({
  form: f,
  onChange,
  running,
  accounts,
  currency,
  nameMax = 60,
  children,
}: {
  form: ProjectForm;
  onChange: (f: ProjectForm) => void;
  /** The money is in the project already (no transfer). */
  running: boolean;
  /** Where it can pay. */
  accounts: { value: string; label: string }[];
  currency: string;
  nameMax?: number;
  /** Under the amount: where new money comes from. */
  children?: ReactNode;
}) {
  const set = (patch: Partial<ProjectForm>) => onChange({ ...f, ...patch });
  const { ratePct, roundDays } = termsOf(f);
  return (
    <>
      <Group label={running ? 'Already running' : 'New money'}>
        <InputRow
          label="Name"
          value={f.name}
          onInput={name => set({ name })}
          placeholder="Project 1"
          maxLength={nameMax}
        />
        <AmountField
          label={running ? 'In the project now' : 'Amount'}
          value={f.amount}
          currency={currency}
          onChange={amount => set({ amount })}
        />
        {children}
        <InputRow
          label="Expected % a round"
          value={f.rate}
          onInput={rate => set({ rate })}
          placeholder="4"
          inputMode="decimal"
        />
        <InputRow
          label="Round (days)"
          value={f.days}
          onInput={days => set({ days })}
          inputMode="numeric"
        />
        <DateRow
          label={running ? 'This round started' : 'Starts'}
          value={f.started}
          onChange={started => set({ started })}
        />
        <PickerRow
          label="Pays into"
          value={f.into}
          options={accounts}
          onChange={into => set({ into })}
        />
      </Group>
      <Segmented
        label="Type"
        value={f.mode}
        onChange={mode => set({ mode })}
        options={[
          { value: 'RECURRING', label: 'Recurring' },
          { value: 'FIXED', label: 'Fixed (one round)' },
        ]}
      />
      {!projectProblem(f) && (
        <p className="mx-4 text-[14px] text-muted">
          → due {monthDay(dueOf(f.started, roundDays))} · expect ~
          {formatMoney(expectedOf(f.amount!, bpOf(ratePct)), currency)}
        </p>
      )}
    </>
  );
}
