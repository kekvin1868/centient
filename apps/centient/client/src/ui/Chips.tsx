// A question answered with one tap: ready answers as chips, and (with `own`) a last chip to type another one in.
// The picked chip is filled with the form's colour (`--proj`), ringed and ticked; the others are only outlined, so
// what is chosen never looks like a hint.
import { useId, useState } from 'react';

/** Digits only; with `decimal`, one point or comma as well. */
const numeric = (s: string, decimal: boolean) =>
  decimal ? s.replace(/[^\d.,]/g, '').replace(/([.,].*?)[.,]+/g, '$1') : s.replace(/\D/g, '');

export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  own,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: string;
  onChange: (v: T) => void;
  /** A chip to type in: what follows the number ("%", "days") and which keypad. */
  own?: { unit: string; inputMode: 'numeric' | 'decimal' };
}) {
  const id = useId();
  // Typing "4" on the way to "4,5" must not jump to the 4 chip: the typed chip keeps it until another is tapped.
  const [typed, setTyped] = useState(value !== '' && !options.some(o => o.value === value));
  const chip = (on: boolean) =>
    `min-h-11 rounded-sm border-2 text-[16px] ${on ? 'border-on-violet bg-[var(--proj)] font-bold text-on-violet' : 'border-edge bg-raised text-ink'}`;
  return (
    <div className="mx-4 flex flex-col gap-1.5">
      <span id={id} className="text-[15px] font-bold">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-1.5">
        {options.map(o => {
          const on = !typed && o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setTyped(false);
                onChange(o.value);
              }}
              className={`flex-1 px-1 ${chip(on)}`}
            >
              {o.label}
            </button>
          );
        })}
        {own && (
          <label
            className={`flex flex-[1.3] items-center justify-center gap-1 px-2 focus-within:border-ink ${chip(typed)}`}
          >
            <input
              aria-label={`${label}, other`}
              inputMode={own.inputMode}
              placeholder="Other"
              className="w-full min-w-0 bg-transparent text-center outline-none placeholder:text-ink placeholder:opacity-100"
              value={typed ? value : ''}
              onChange={e => {
                const v = numeric(e.target.value, own.inputMode === 'decimal');
                setTyped(v !== '');
                onChange(v as T);
              }}
            />
            {typed && <span className="shrink-0">{own.unit}</span>}
          </label>
        )}
      </div>
    </div>
  );
}
