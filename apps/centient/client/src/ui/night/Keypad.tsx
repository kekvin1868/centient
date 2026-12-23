// Cash App's keypad: a big amount over a 4×4 grid, sums included (the last column; a keyboard has brackets too). The
// sum shows above its result. Rupiah only, in whole rupiah (IDR has no minor digits), so the digits typed are the
// minor units.
// pressKey() is pure; keypadKey() maps a keyboard press onto it; keypadValue() reads what was typed.
import type { ReactNode } from 'react';
import { evalAmount } from '../../lib/amount';
import { formatMoney } from '../../lib/format';

/** Row by row: what a key shows, and what it types when that differs. */
const KEYS: { k: string; type?: string; name?: string }[] = [
  ...['1', '2', '3'].map(k => ({ k })),
  { k: '÷', type: '/', name: 'Divide' },
  ...['4', '5', '6'].map(k => ({ k })),
  { k: '×', type: '*', name: 'Times' },
  ...['7', '8', '9'].map(k => ({ k })),
  { k: '−', type: '-', name: 'Minus' },
  ...['000', '0'].map(k => ({ k })),
  { k: '⌫', name: 'Delete' },
  { k: '+', name: 'Plus' },
];
const MAX_DIGITS = 12;

const SIGNS = '+-*/';
const OPS = `${SIGNS}()`;

/**
 * The text after pressing `k`, or null when the press is refused (a number too long, a leading zero, a sign with
 * nothing before it). A second sign in a row replaces the first.
 */
export function pressKey(digits: string, k: string): string | null {
  if (k === '⌫') return digits.slice(0, -1);
  if (k === 'clear') return '';
  if (SIGNS.includes(k))
    return !digits || digits.endsWith('(') ? null : digits.replace(/[-+*/]$/, '') + k;
  if (OPS.includes(k)) return digits + k;
  const tail = digits.match(/\d*$/)![0]; // the number being typed
  if (tail.length + k.length > MAX_DIGITS || (!tail && /^0+$/.test(k))) return null;
  return digits + k;
}

/** What was typed, in rupiah: 0 when nothing, null when a sum can't be worked out (or is below zero). */
export const keypadValue = (digits: string) => (digits ? evalAmount(digits, 'IDR') : 0);

/** Keyboard: digits, K adds 000, J or M adds 000000 (rb / jt), + - * x / ( ) for sums, Backspace, Delete clears. */
export function keypadKey(e: KeyboardEvent): string | null {
  const k = e.key.toLowerCase();
  if (/^\d$/.test(k)) return k;
  if (OPS.includes(k)) return k;
  if (k === 'x') return '*';
  if (k === 'k') return '000';
  if (k === 'j' || k === 'm') return '000000';
  if (k === 'backspace') return '⌫';
  if (k === 'delete') return 'clear';
  return null;
}

/** The sum as it reads on the keys, numbers grouped: "500.000 − 20.000". */
const shownSum = (digits: string) =>
  digits
    .replace(/\d+/g, n => Number(n).toLocaleString('id-ID'))
    .replace(/[-+*/]/g, o => ` ${KEYS.find(x => (x.type ?? x.k) === o)!.k} `);

/** The longest start of a sum that works out, with its open brackets closed; 0 when none does. */
function soFar(digits: string) {
  for (let n = digits.length - 1; n > 0; n--) {
    const t = digits.slice(0, n);
    const open = t.split('(').length - t.split(')').length;
    const v = open >= 0 ? evalAmount(t + ')'.repeat(open), 'IDR') : null;
    if (v !== null) return v;
  }
  return 0;
}

export function Keypad({
  digits,
  onPress,
  empty,
  refused = 0,
  between,
}: {
  digits: string;
  onPress: (k: string) => void;
  empty: string;
  refused?: number;
  /** Shown between the amount and the keys (what the amount does, e.g. the pour bar). */
  between?: ReactNode;
}) {
  const sum = /\D/.test(digits);
  const v = keypadValue(digits);
  // A half-typed sum shows what it comes to so far (never "?": ??? means "not set" here); the sum line turns pink.
  const shown = !digits ? null : formatMoney(v ?? soFar(digits)).replace(/^Rp/, '');
  const size = !shown ? 56 : shown.length > 9 ? 34 : shown.length > 6 ? 44 : 56;
  return (
    <>
      {sum && <div className={`k-sum ${v === null ? 'bad' : ''}`}>{shownSum(digits)}</div>}
      <div
        key={refused}
        className={`k-amt money ${shown ? '' : 'unk'} ${refused ? 'shake' : ''}`}
        style={{ fontSize: size }}
        aria-live="polite"
      >
        {shown ? (
          <>
            <span className="cur">Rp</span>
            {shown}
          </>
        ) : (
          empty
        )}
      </div>
      {between}
      <div className="k-keys">
        {KEYS.map(({ k, type, name }) => (
          <button
            key={k}
            type="button"
            className={type || k === '+' ? 'op' : undefined}
            aria-label={name ?? k}
            onClick={() => onPress(type ?? k)}
          >
            {k}
          </button>
        ))}
      </div>
    </>
  );
}
