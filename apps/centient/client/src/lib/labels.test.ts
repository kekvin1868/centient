import { beforeEach, describe, expect, it } from 'vitest';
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
