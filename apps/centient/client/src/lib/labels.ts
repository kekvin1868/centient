// Emoji and plain-word titles for entries. Emoji mark categories; interface icons come from Phosphor.
import type { EntryView } from '../../../src/repos/entries';
import type { Command } from '../../../src/lib/schemas';
import { pocketColor } from './pocketColors';
import { catalog, nameOf, type Catalog } from './state';

const CATEGORY_EMOJI: Record<string, string> = {
  'Food & Drink': '🍜',
  Transport: '🚗',
  'Home & Bills': '🏠',
  Shopping: '🛍️',
  Health: '💊',
  Fun: '🎬',
  Education: '📚',
  'Family & Giving': '💌',
  'Fees & Interests': '🧾',
  Other: '📦',
  Salary: '💼',
  'Angpao & THR': '🧧',
  'Interest & cashback': '💸',
  'Opening balance': '🏁',
  'Balance adjustment': '⚖️',
  'Other income': '💰',
  Returns: '↩️',
};

export function categoryEmoji(name: string | undefined, type: Command['type'] = 'EXPENSE'): string {
  if (type === 'TRANSFER') return '🔁';
  if (type === 'ALLOCATE') return '🫙';
  return (name && CATEGORY_EMOJI[name]) ?? (type === 'INCOME' ? '💰' : '🧾');
}

/** "BCA · Rent": a pocket named with its account. */
export function pocketLabel(id: string) {
  const cat = catalog.value;
  const e = cat.envelopes.find(x => x.id === id);
  return e ? `${nameOf(cat.accounts, e.account_id)} · ${e.name}` : '';
}

export const titleCase = (s: string) => s.replace(/\b\p{L}/gu, c => c.toUpperCase());

/** Where money sits: the account, and the pocket when the account has more than its Main. */
export type Place = {
  accountId: string;
  account: string;
  pocket: { name: string; color: string } | null;
};

export function placeOf(cat: Catalog, accountId: string, pocketId?: string | null): Place {
  const main = cat.accounts.find(a => a.id === accountId)?.default_envelope_id ?? null;
  const pockets = cat.envelopes.filter(e => e.account_id === accountId && !e.archived_at);
  const id = pocketId ?? main;
  const e = cat.envelopes.find(x => x.id === id);
  const named = e && (e.id !== main || pockets.length > 1);
  return {
    accountId,
    account: nameOf(cat.accounts, accountId),
    pocket: named
      ? { name: e.name, color: pocketColor(e.color, pockets.indexOf(e), e.id === main) }
      : null,
  };
}

type EntryRow = {
  emoji: string;
  title: string;
  /** Category, account and split in one line. */
  sub: string;
  /** For a list that shows `place` on its own line: `sub` without the account. */
  about?: string;
  place?: Place;
  amount: number;
  currency: string;
  tone: 'out' | 'in' | 'neutral';
};

/** How an entry reads in a list: from its saved command, or from its first transaction for system entries. */
export function entryRow(e: EntryView & { command: Command | null }, cat: Catalog): EntryRow {
  const row = baseRow(e, cat);
  return e.icon ? { ...row, emoji: e.icon } : row;
}

function baseRow(e: EntryView & { command: Command | null }, cat: Catalog): EntryRow {
  const name = (rows: { id: string; name: string }[], id?: string | null) =>
    rows.find(r => r.id === id)?.name ?? '';
  // Only a deleted project keeps its entries, so an account that is gone was one (its name is in the note).
  const account = (id?: string | null) =>
    nameOf(cat.accounts, id) || (cat.accounts.length ? 'Deleted project' : '');
  const accCur = (id?: string | null) =>
    cat.accounts.find(a => a.id === id)?.currency_code ?? 'IDR';
  const c = e.command;
  if (e.kind !== 'USER' || !c) {
    const t = e.transactions[0];
    const line = t?.entries[0];
    const category = name(cat.categories, t?.category_id);
    const opening = e.kind === 'OPENING';
    return {
      emoji: opening ? '🏁' : '⚖️',
      title: opening ? 'Starting balance' : 'Balance correction',
      sub: [
        account(line?.account_id),
        !opening && category !== 'Balance adjustment' ? category : '',
      ]
        .filter(Boolean)
        .join(' · '),
      amount: Math.abs(line?.amount ?? 0),
      currency: accCur(line?.account_id),
      tone: (line?.amount ?? 0) < 0 ? 'out' : 'in',
    };
  }
  switch (c.type) {
    case 'EXPENSE':
    case 'INCOME': {
      const category = name(cat.categories, c.categoryId);
      const split =
        c.type === 'EXPENSE' && c.split
          ? `split with ${c.split.people}`
          : c.type === 'EXPENSE' && c.pot
            ? `pot of ${c.pot.people}`
            : '';
      // The pocket the money really moved in: a saved entry's own lines know it even when it left it to the default.
      const own = new Set(cat.envelopes.filter(x => x.account_id === c.accountId).map(x => x.id));
      const line = e.transactions.flatMap(t => t.allocations).find(a => own.has(a.envelope_id));
      return {
        emoji: categoryEmoji(category, c.type),
        title: c.merchant
          ? titleCase(c.merchant)
          : category || (c.type === 'EXPENSE' ? 'Spent' : 'Received'),
        sub: [c.merchant ? category : '', name(cat.accounts, c.accountId), split]
          .filter(Boolean)
          .join(' · '),
        about: [c.merchant ? category : '', split].filter(Boolean).join(' · '),
        place: placeOf(cat, c.accountId, line?.envelope_id ?? c.envelopeId),
        amount: c.amount,
        currency: accCur(c.accountId),
        tone: c.type === 'EXPENSE' ? 'out' : 'in',
      };
    }
    case 'TRANSFER': {
      // Named only when it isn't Main: the title already says which accounts.
      const pocket = (accountId: string, id?: string) =>
        id && id !== cat.accounts.find(a => a.id === accountId)?.default_envelope_id
          ? name(cat.envelopes, id)
          : '';
      const from = pocket(c.fromAccountId, c.fromEnvelopeId);
      const to = pocket(c.toAccountId, c.toEnvelopeId);
      return {
        emoji: '🔁',
        title: `${account(c.fromAccountId)} → ${account(c.toAccountId)}`,
        sub: [
          (cat.accounts.some(a => a.id === c.fromAccountId && a.kind === 'IOU')
            ? 'Paid back'
            : 'Moved') +
            (from && ` from ${from}`) +
            (to && ` into ${to}`),
          c.fee ? 'admin fee' : '',
          c.note ?? '',
        ]
          .filter(Boolean)
          .join(' · '),
        amount: c.amount,
        currency: accCur(c.fromAccountId),
        tone: 'neutral',
      };
    }
    case 'ALLOCATE': {
      const giver = cat.envelopes.find(x => x.id === c.fromEnvelopeId);
      return {
        emoji: '🫙',
        title: `${giver?.name ?? ''} → ${name(cat.envelopes, c.toEnvelopeId)}`,
        // Every account has a Main, so "Main → Food" alone doesn't say whose.
        sub: giver ? `Moved in ${account(giver.account_id)}` : 'Moved between pockets',
        amount: c.amount,
        currency: giver?.currency_code ?? 'IDR',
        tone: 'neutral',
      };
    }
  }
}
