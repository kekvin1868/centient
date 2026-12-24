import { payAccounts } from '../../models/project';
import { useBalances } from '../../models/useWaiting';
import type { AccountOption } from '../accounts/AccountTile';

/** The accounts a project can take from or pay into, as tiles, with what is in each. */
export function useAccountOptions(currency?: string): AccountOption[] {
  const { data } = useBalances();
  const held = new Map(data?.accounts.map(a => [a.id, a.balance]));
  return payAccounts(currency).map(a => ({
    value: a.id,
    label: a.name,
    kind: a.kind,
    currency: a.currency_code,
    balance: held.get(a.id),
  }));
}
