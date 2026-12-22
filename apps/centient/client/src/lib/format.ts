// Display formatting and the plain words the UI uses instead of engineering terms.
import { CURRENCIES, DECIMALS } from '@centient/money';

/** Rupiah the Indonesian way (Rp25.000); other money keeps its decimals (USD 20.50, KWD 1.250, JPY 1,500), crypto only the ones in use (BTC 0.001). */
export function formatMoney(minor: number, currency = 'IDR'): string {
  const sign = minor < 0 ? '-' : '';
  const d = DECIMALS[currency] ?? 0;
  const major = Math.abs(minor) / 10 ** d;
  if (currency === 'IDR')
    return `${sign}Rp${major.toLocaleString('id-ID', { maximumFractionDigits: 0 })}`;
  const s = major.toLocaleString('en-US', {
    minimumFractionDigits: CURRENCIES.find(c => c.code === currency)?.kind === 'CRYPTO' ? 0 : d,
    maximumFractionDigits: d,
  });
  return `${sign}${currency} ${s}`;
}

export const ACCOUNT_KINDS: Record<string, string> = {
  BANK: 'Bank',
  DEBIT_CARD: 'Debit card',
  EWALLET: 'E-wallet',
  CASH: 'Cash',
  CREDIT_CARD: 'Credit card',
  PAYLATER: 'Pay later',
  EXCHANGE: 'Crypto exchange',
  IOU: 'Friends owe you',
  PROJECT: 'Project',
};

/** Day of the month for a card's bill days; 31 lands on the month's last day (Feb 28, Apr 30). */
export const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => ({
  value: String(i + 1),
  label: i === 30 ? 'Last day (31)' : String(i + 1),
}));

export const POCKET_KINDS = { SPENDING: 'Spending', SAVINGS: 'Savings', GOAL: 'Goal' } as const;
/** A category's kind in plain words, in the order Settings lists them. */
export const CATEGORY_KINDS = { EXPENSE: 'Spending', INCOME: 'Income' } as const;

/** "Today", "Yesterday", else "Mon 12 Oct" (dates are YYYY-MM-DD in Jakarta time). */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today';
  const d = new Date(`${day}T00:00:00Z`);
  if (Date.parse(`${today}T00:00:00Z`) - d.getTime() === 864e5) return 'Yesterday';
  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** The line under a goal's progress (Q38): what to put in each cycle and by when, or where it stands; null for none. */
export function goalLine(g: {
  state: string;
  neededPerCycle: number | null;
  cyclesLeft: number | null;
  targetDate: string | null;
  currency: string;
}): string | null {
  if (g.state === 'REACHED') return 'Goal reached';
  if (g.state === 'PAST_TARGET_DATE') return 'Past target date';
  if (g.neededPerCycle === null || !g.cyclesLeft || !g.targetDate) return null;
  const by = new Date(`${g.targetDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${formatMoney(g.neededPerCycle, g.currency)} a cycle · by ${by} (${g.cyclesLeft} ${g.cyclesLeft === 1 ? 'cycle' : 'cycles'} left)`;
}

/** Short rupiah for tight spots (Rp150rb, Rp1,8jt, Rp2,5M); other currencies keep formatMoney. */
export function shortMoney(minor: number, currency = 'IDR'): string {
  if (currency !== 'IDR') return formatMoney(minor, currency);
  const sign = minor < 0 ? '-' : '';
  const v = Math.abs(minor);
  const fmt = (n: number, unit: string) =>
    `${sign}Rp${n.toLocaleString('id-ID', { maximumFractionDigits: n < 100 ? 1 : 0 })}${unit}`;
  if (v >= 1e9) return fmt(v / 1e9, 'M');
  if (v >= 1e6) return fmt(v / 1e6, 'jt');
  if (v >= 1e3) return fmt(v / 1e3, 'rb');
  return formatMoney(minor, currency);
}

/** "5 Dec 2026" for a day (YYYY-MM-DD); empty for none. */
export const dateText = (d: string) =>
  d
    ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '';
