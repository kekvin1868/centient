import { beforeEach, describe, expect, it } from 'vitest';
import { entryRow, placeOf } from './labels';
import { catalog, setStartPocket, startPocket, type Catalog } from './state';

const account = (id: string, name: string, kind = 'BANK') => ({
  id,
  name,
  kind,
  currency_code: 'IDR',
  default_envelope_id: `${id}:main`,
  archived_at: null,
});
const pocket = (
  id: string,
  account_id: string,
  name: string,
  archived_at: string | null = null,
) => ({
  id,
  account_id,
  name,
  color: null,
  currency_code: 'IDR',
  archived_at,
});
const cat = {
  accounts: [account('bca', 'BCA'), account('ovo', 'OVO')],
  envelopes: [
    pocket('bca:main', 'bca', 'Main'),
    pocket('food', 'bca', 'Food'),
    pocket('old', 'bca', 'Old', '2026-12-01'),
    pocket('ovo:main', 'ovo', 'Main'),
  ],
  categories: [{ id: 'eat', name: 'Food & Drink', kind: 'EXPENSE' }],
} as unknown as Catalog;

const entry = (command: object, envelope_id?: string) =>
  ({
    id: 'e',
    kind: 'USER',
    icon: null,
    command,
    transactions: [{ entries: [], allocations: envelope_id ? [{ envelope_id, amount: -1 }] : [] }],
  }) as unknown as Parameters<typeof entryRow>[0];
const spent = { type: 'EXPENSE', accountId: 'bca', categoryId: 'eat', merchant: 'kopi', amount: 1 };
const where = (e: ReturnType<typeof entry>) => {
  const p = entryRow(e, cat).place!;
  return [p.account, p.pocket?.name ?? null];
};

describe('where an entry sits', () => {
  it('names the pocket, Main too once there is another; an account with only Main has none to name', () => {
    expect(placeOf(cat, 'bca', 'food').pocket?.name).toBe('Food');
    expect(placeOf(cat, 'bca').pocket?.name).toBe('Main');
    expect(placeOf(cat, 'bca', 'old').pocket?.name).toBe('Old');
    expect(placeOf(cat, 'ovo').pocket).toBeNull();
  });
  it('reads the saved lines first: a pocket since deleted moved its money to Main', () => {
    expect(where(entry({ ...spent, envelopeId: 'food' }, 'food'))).toEqual(['BCA', 'Food']);
    expect(where(entry({ ...spent, envelopeId: 'gone' }, 'bca:main'))).toEqual(['BCA', 'Main']);
    expect(where(entry({ ...spent, envelopeId: 'food' }))).toEqual(['BCA', 'Food']);
  });
  it('says which pocket a move left or reached, and whose pockets a move inside an account is about', () => {
    const move = { type: 'TRANSFER', fromAccountId: 'bca', toAccountId: 'ovo', amount: 1 };
    expect(entryRow(entry(move), cat).sub).toBe('Moved');
    expect(entryRow(entry({ ...move, fromEnvelopeId: 'food' }), cat).sub).toBe('Moved from Food');
    expect(
      entryRow(entry({ type: 'ALLOCATE', fromEnvelopeId: 'bca:main', toEnvelopeId: 'food' }), cat),
    ).toMatchObject({ title: 'Main → Food', sub: 'Moved in BCA' });
  });
});

describe('the pocket a new entry starts on', () => {
  beforeEach(() => {
    catalog.value = cat;
    setStartPocket('bca', null);
  });
  it('is kept per account', () => {
    setStartPocket('bca', 'food');
    expect(startPocket('bca')).toBe('food');
    expect(startPocket('ovo')).toBeNull();
    expect(startPocket(null)).toBeNull();
  });
  it('falls back to Main when the pocket is hidden, gone or another account’s', () => {
    for (const id of ['old', 'gone', 'ovo:main']) {
      setStartPocket('bca', id);
      expect(startPocket('bca')).toBeNull();
    }
  });
});
