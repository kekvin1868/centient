// An account as a tile in its kind's colour, with its balance. Two ways to pick one: AccountPick is a single tile
// with the phone's own wheel laid over it (a form's "Money from"), AccountChoices lists every one to tap (a question
// whose whole point is the account: where a deleted project's money goes).
import type { ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { useCountUp } from '../../lib/motion';
import { ICON } from './kindIcons';

export type AccountOption = {
  value: string;
  label: string;
  kind: string;
  currency?: string;
  /** Unknown until the balances have loaded: the tile then shows the name only. */
  balance?: number | null;
  /** What the open form is about to do to it: AccountPick rolls the balance to what is left, live. */
  change?: number;
};

function Badge({ kind }: { kind: string }) {
  const Icon = ICON[kind] ?? ICON.BANK;
  return (
    <span
      aria-hidden="true"
      className={`rarity-${kind} grid h-8 w-8 shrink-0 place-items-center rounded-sm border border-on-violet bg-[var(--rarity)] text-on-violet`}
    >
      <Icon size={18} weight="bold" />
    </span>
  );
}

const money = (o: AccountOption, plus = 0) =>
  o.balance == null ? '' : formatMoney(o.balance + plus, o.currency ?? 'IDR');

/** The tile's balance, rolling to what is left while an amount is typed. */
function Left({ o, balance }: { o: AccountOption; balance: number }) {
  const shown = useCountUp(balance + (o.change ?? 0));
  const tone = !o.change ? 'text-muted' : shown < 0 ? 'text-negative' : 'text-ink';
  return (
    <span
      className={`min-h-[21px] text-[14px] tabular-nums transition-colors duration-200 ${tone} ${o.change ? 'font-bold' : ''}`}
    >
      {formatMoney(shown, o.currency ?? 'IDR')}
    </span>
  );
}

/** One tile that opens the phone's wheel. `label` is on the tile and its name for screen readers. */
export function AccountPick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: AccountOption[];
  onChange: (v: string | null) => void;
}) {
  const o = options.find(x => x.value === value);
  return (
    <span className="panel relative flex min-w-0 flex-1 flex-col gap-1.5 rounded-md bg-raised p-2 focus-within:outline-2 focus-within:outline-ink">
      <span className="flex justify-between gap-1 text-[14px]">
        {label} <span aria-hidden="true">▾</span>
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <Badge kind={o?.kind ?? 'ALL'} />
        <span className="min-w-0 truncate text-[17px] font-bold">{o?.label ?? 'Pick one'}</span>
      </span>
      {/* Keyed: another account starts at its own balance instead of rolling over from the last one. */}
      {o?.balance != null ? (
        <Left key={o.value} o={o} balance={o.balance} />
      ) : (
        <span className="min-h-[21px]" />
      )}
      <select
        aria-label={label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        value={value ?? ''}
        onChange={e => onChange(e.target.value || null)}
      >
        {!o && <option value="">Pick one</option>}
        {options.map(x => (
          <option key={x.value} value={x.value}>
            {x.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/** What a tile says: name, and its balance now → after `plus` lands in it. */
export function AccountFace({ o, plus = 0 }: { o: AccountOption; plus?: number }) {
  return (
    <>
      <Badge kind={o.kind} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[17px] font-bold">{o.label}</span>
        <span className="text-[14px] tabular-nums">
          {money(o)}
          {plus > 0 && o.balance != null && (
            <>
              {' → '}
              <b className="font-bold">{money(o, plus)}</b>
            </>
          )}
        </span>
      </span>
    </>
  );
}

/** Every account as a tile to tap; the picked one shows its balance after `plus`. `children`: more choices under them. */
export function AccountChoices({
  label,
  value,
  options,
  plus,
  onChange,
  children,
}: {
  label: string;
  value: string | null;
  options: AccountOption[];
  plus: number;
  onChange: (v: string) => void;
  children?: ReactNode;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-2">
      {options.map(o => (
        <ChoiceTile key={o.value} on={o.value === value} onPick={() => onChange(o.value)}>
          <AccountFace o={o} plus={o.value === value ? plus : 0} />
        </ChoiceTile>
      ))}
      {children}
    </div>
  );
}

/** One radio tile: a ring and a dot when it is the one, so it never rests on colour alone. */
export function ChoiceTile({
  on,
  onPick,
  dashed,
  children,
}: {
  on: boolean;
  onPick: () => void;
  dashed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`flex min-h-14 w-full items-center gap-2.5 rounded-md border-2 px-2.5 py-2 text-left ${dashed ? 'border-dashed' : ''} ${on ? 'border-on-violet bg-[var(--proj)] text-on-violet' : 'border-edge bg-raised text-ink'}`}
    >
      {children}
      <span
        aria-hidden="true"
        className="grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 border-current"
      >
        {on && <span className="h-2.5 w-2.5 rounded-full bg-current" />}
      </span>
    </button>
  );
}
