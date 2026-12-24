// A project's form, the same wherever one is added or changed: the Projects tab (new money or already running), the
// first run (already running) and Edit. Top to bottom it is the project's story: its name, the money, which account
// it leaves and which one the shares reach, the share and how often, and what the first payout will be.
import type { ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { jakartaToday, monthDay } from '../../models/dates';
import { bpOf, dueOf, expectedOf, type NewProject } from '../../models/project';
import { Chips } from '../../ui/Chips';
import { DateRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { useSumInput } from '../../ui/useSumInput';
import { AccountPick, type AccountOption } from '../accounts/AccountTile';
import { Plant, type Stage } from './Plant';

export type ProjectForm = {
  /** Empty = the ready name (`auto`), which the field shows. */
  name: string;
  amount: number | null;
  /** As typed: "4" or "3,75". */
  rate: string;
  days: string;
  started: string;
  into: string | null;
  mode: NewProject['mode'];
};
/** `new`: money leaves an account now. `running`: it is in there already. `edit`: only the terms. */
export type FormKind = 'new' | 'running' | 'edit';

export const emptyProject = (into: string | null): ProjectForm => ({
  name: '',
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
export function projectProblem(f: ProjectForm, kind: FormKind = 'new'): string | null {
  const { ratePct, roundDays } = termsOf(f);
  if (kind !== 'edit' && !f.amount) return 'Enter the amount';
  if (!f.rate || !(ratePct >= 0 && ratePct <= 100)) return 'Pick the share %';
  if (!(Number.isInteger(roundDays) && roundDays >= 1 && roundDays <= 366))
    return 'Pick 1 to 366 days';
  if (!f.into) return 'Pick where it pays';
  if (f.started > jakartaToday()) return "The start day can't be after today";
  return null;
}

const STAGE: Record<FormKind, Stage> = { new: 'seed', running: 'sprout', edit: 'bush' };
const SHARES = ['3', '4', '5'].map(value => ({ value, label: `${value}%` }));
const LENGTHS = ['7', '14', '30'].map(value => ({ value, label: value }));
const MODES = [
  { value: 'RECURRING' as const, label: '↻ Keep going' },
  { value: 'FIXED' as const, label: '↩ Money back' },
];

function Amount({
  label,
  value,
  currency,
  onChange,
}: {
  label: string;
  value: number | null;
  currency: string;
  onChange: (v: number | null) => void;
}) {
  const { input, below, text } = useSumInput(value, currency, onChange, true);
  return (
    <label className="panel mx-4 block rounded-md bg-raised px-3 pb-2 pt-2.5 focus-within:outline-2 focus-within:outline-ink">
      <span className="text-[15px] font-bold">{label}</span>
      {/* A long amount shrinks to fit, like BigMoney; 0.62em is about one digit. */}
      <span
        className="money-big flex items-baseline gap-1.5"
        style={{
          fontSize: `min(38px, calc((min(100vw, 640px) - 80px) / ${(text.length + 2) * 0.62}))`,
        }}
      >
        <span className="text-[0.55em]">{currency === 'IDR' ? 'Rp' : currency}</span>
        <input
          className="num w-full min-w-0 bg-transparent outline-none placeholder:text-muted placeholder:opacity-100"
          aria-label={label}
          placeholder="0"
          {...input}
        />
      </span>
      {below}
    </label>
  );
}

export function ProjectFields({
  form: f,
  onChange,
  kind,
  auto,
  look,
  accounts,
  currency,
  nameMax = 60,
  children,
}: {
  form: ProjectForm;
  onChange: (f: ProjectForm) => void;
  kind: FormKind;
  /** The name it gets when none is typed. */
  auto: string;
  /** Its colour (`proj-*`). */
  look: string;
  /** Where it can pay. */
  accounts: AccountOption[];
  currency: string;
  nameMax?: number;
  /** Beside "Pays into": the account new money leaves. */
  children?: ReactNode;
}) {
  const set = (patch: Partial<ProjectForm>) => onChange({ ...f, ...patch });
  const { ratePct, roundDays } = termsOf(f);
  const ready = roundDays >= 1 && roundDays <= 366;
  return (
    <div className={`${look} flex flex-col gap-4 pt-4`}>
      <label className="panel halftone relative mx-4 flex items-center gap-3 rounded-md bg-[var(--proj)] p-2.5 text-on-violet">
        <Plant stage={STAGE[kind]} size={48} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[14px]">Name</span>
          <input
            aria-label="Name"
            className="w-full min-w-0 border-b-2 border-dashed border-on-violet bg-transparent text-[22px] font-bold outline-none placeholder:text-on-violet placeholder:opacity-100 focus:border-solid"
            value={f.name}
            placeholder={auto}
            maxLength={nameMax}
            autoComplete="off"
            onChange={e => set({ name: e.target.value })}
          />
        </span>
      </label>

      {kind !== 'edit' && (
        <Amount
          label={kind === 'new' ? 'How much' : 'Money in it now'}
          value={f.amount}
          currency={currency}
          onChange={amount => set({ amount })}
        />
      )}

      <div className="mx-4 flex items-stretch gap-1.5">
        {children && (
          <>
            {children}
            <span aria-hidden="true" className="self-center text-[18px]">
              ▸
            </span>
          </>
        )}
        <AccountPick
          label="Pays into"
          value={f.into}
          options={accounts}
          onChange={into => set({ into })}
        />
      </div>

      <Chips
        label="Share each round"
        options={SHARES}
        value={f.rate}
        onChange={rate => set({ rate })}
        own={{ unit: '%', inputMode: 'decimal' }}
      />
      <Chips
        label="Days in a round"
        options={LENGTHS}
        value={f.days}
        onChange={days => set({ days })}
        own={{ unit: 'days', inputMode: 'numeric' }}
      />
      <Chips
        label="After a round"
        options={MODES}
        value={f.mode}
        onChange={mode => set({ mode })}
      />

      {kind !== 'edit' && (
        <>
          {/* The list brings its own 24px around it; the form's gap is enough. */}
          <div className="-my-6">
            <Group>
              <DateRow
                label={kind === 'new' ? 'Starts' : 'This round started'}
                value={f.started}
                onChange={started => set({ started })}
              />
            </Group>
          </div>
          {ready && (
            <p className="payouts mx-4 flex flex-wrap items-center justify-between gap-2 whitespace-nowrap rounded-md border-2 p-3">
              <span className="flex flex-col text-[14px]">
                Next payout
                <b className="text-[17px] font-bold">{monthDay(dueOf(f.started, roundDays))}</b>
              </span>
              <b className="payouts-amount text-[22px] font-bold tabular-nums">
                +{formatMoney(expectedOf(f.amount ?? 0, bpOf(ratePct || 0)), currency)}
              </b>
            </p>
          )}
        </>
      )}
    </div>
  );
}
