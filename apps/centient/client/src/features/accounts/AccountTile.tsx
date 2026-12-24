// An account as a tile in its kind's colour, with its balance. AccountPick is a single tile with the phone's own
// wheel laid over it (a form's "Money from").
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
