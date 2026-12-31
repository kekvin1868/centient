// Amount inputs that take sums ("25.000 x 4"). The phone's number pad has no operators, so while the field is
// focused on a touch screen a row of them shows under it; they type at the caret and never take focus, so the keyboard stays up.
// A sum keeps its text as typed with "= Rp 100.000" under it, and becomes the grouped result on blur. A long one shrinks
// until all of it shows: the field takes its size times `--fit`, which is set on the box around it (its "Rp" shrinks too).
import { DECIMALS } from '@centient/money';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from 'react';
import { amountInput, showAmount } from '../lib/amount';
import { formatMoney } from '../lib/format';

/** An iPhone zooms in on a field whose text is smaller than this (px). */
const SMALLEST = 16;
const KEYS = ['+', '−', '×', '÷', '(', ')', '⌫'];
// Touch screens only: a keyboard has the operators already.
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Props for the <input>, and what goes under it (the result line and the operator row). onChange also says
 * whether the text is a sum that can't be worked out (minor is null then too). */
export function useSumInput(
  value: number | null,
  currency: string,
  onChange: (minor: number | null, invalid: boolean) => void,
  /** The keyboard types digits only (and a decimal point where the currency has cents); sums come from the keys. */
  numbersOnly = false,
) {
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(showAmount(value, currency));
  const [focused, setFocused] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A new value from outside (or a new currency) replaces the text; our own typing already matches it.
  useEffect(() => {
    if (amountInput(text, currency).minor !== value) setText(showAmount(value, currency));
  }, [value, currency]);
  useEffect(() => () => clearTimeout(leaving.current), []);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!box) return;
    // With Reduce Motion on, styles.css gives every change 1 ms: measured right away, it would still be the last size.
    box.style.transitionProperty = el.style.transitionProperty = 'none';
    box.style.removeProperty('--fit');
    if (el.scrollWidth <= el.clientWidth) return;
    const least = SMALLEST / parseFloat(getComputedStyle(el).fontSize);
    const fit = Math.max(least, (0.98 * el.clientWidth) / el.scrollWidth);
    box.style.setProperty('--fit', String(Math.min(1, fit)));
  }, [text, currency]);
  // Refused before it lands, so nothing flickers and the caret stays. Our own keys don't raise beforeinput.
  useEffect(() => {
    const el = ref.current;
    if (!numbersOnly || !el) return;
    const guard = (e: InputEvent) => {
      const typed = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
      const ok = /^insertFrom/.test(e.inputType)
        ? /^\s*(rp\.?)?[\d.,\s]*$/i // a pasted "Rp5.000.000" is a number too; "5jt" is not
        : DECIMALS[currency]
          ? /^[\d.,]*$/
          : /^\d*$/;
      if (!ok.test(typed)) e.preventDefault();
    };
    el.addEventListener('beforeinput', guard);
    return () => el.removeEventListener('beforeinput', guard);
  }, [numbersOnly, currency]);
  const r = amountInput(text, currency);
  const input = {
    ref,
    value: text,
    inputMode: (DECIMALS[currency] ? 'decimal' : 'numeric') as 'decimal' | 'numeric',
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      // Letters that got past the guard (a paste's "Rp", a keyboard that composes).
      const v = numbersOnly ? e.target.value.replace(/\p{L}+\.?/gu, '') : e.target.value;
      const n = amountInput(v, currency);
      setText(n.text);
      onChange(n.minor, n.invalid);
    },
    onFocus: () => {
      clearTimeout(leaving.current);
      setFocused(true);
    },
    // Blur comes before the click of the tap that caused it: collapsing the row at once would move what was tapped.
    onBlur: () => {
      leaving.current = setTimeout(() => {
        setFocused(false);
        if (r.sum && r.minor !== null) setText(showAmount(r.minor, currency));
      }, 250);
    },
  };
  const below = (
    <>
      {r.sum && (
        <span
          className={`num block text-[15px] font-semibold ${r.invalid ? 'text-negative' : 'text-muted'}`}
          aria-live="polite"
        >
          {r.invalid ? 'Check the amount' : `= ${formatMoney(r.minor!, currency)}`}
        </span>
      )}
      {focused && touch && <MathKeys input={ref} />}
    </>
  );
  // The width (px) the text takes at its smallest, about 0.62em a character: a field beside something else moves to its
  // own line when there is less.
  return { input, below, text, least: Math.ceil(text.length * SMALLEST * 0.62) };
}

function MathKeys({ input }: { input: RefObject<HTMLInputElement | null> }) {
  const row = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    row.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const type = (k: string) => {
    const el = input.current;
    if (!el) return;
    const s = el.selectionStart ?? el.value.length,
      e = el.selectionEnd ?? s;
    if (k === '⌫') el.setRangeText('', s === e ? Math.max(0, s - 1) : s, e, 'end');
    else el.setRangeText(k, s, e, 'end');
    // setRangeText skips React's value tracking, so this input event reaches onChange.
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return (
    <span ref={row} className="mt-2 flex gap-1.5" role="group" aria-label="Math keys">
      {KEYS.map(k => (
        <button
          key={k}
          type="button"
          aria-label={k === '⌫' ? 'Delete' : k}
          tabIndex={-1}
          onPointerDown={e => {
            e.preventDefault();
            type(k);
          }}
          // An iPhone (seen on iOS 27.3) still sends this after the press above was stopped, and left alone it moves
          // the focus out of the field.
          onMouseDown={e => e.preventDefault()}
          className="panel grid h-11 flex-1 place-items-center rounded-[3px] bg-raised text-[18px] font-bold text-ink active:opacity-70"
        >
          {k}
        </button>
      ))}
    </span>
  );
}
