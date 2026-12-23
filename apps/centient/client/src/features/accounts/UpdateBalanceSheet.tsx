// Update balance: type what the bank app shows; the difference is logged, optionally in a category. A card / pay
// later asks what is used now (its balance is that debt, below zero).
import { Block, BlockFooter, Button } from 'konsta/react';
import { useState } from 'react';
import { isCard } from '../../../../src/domain/recurring';
import type { Account } from '../../../../src/repos/accounts';
import { dateText, formatMoney } from '../../lib/format';
import { categoryEmoji } from '../../lib/labels';
import { active, catalog } from '../../lib/state';
import { AmountField } from '../../ui/AmountField';
import { BigMoney } from '../../ui/BigMoney';
import { Group } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { accountApi } from '../../models/account';
import { persist } from '../../models/query';
import { BOOKKEEPING_CATEGORIES } from '../../../../src/domain/categories';

export function UpdateBalanceSheet({
  account,
  onClose,
}: {
  account: (Account & { balance: number }) | null;
  onClose: () => void;
}) {
  const [actual, setActual] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  if (!account) return null;
  const cur = account.currency_code;
  const card = isCard(account.kind);
  // A card's field is what is used (a positive number); its balance is minus that.
  const sign = card ? -1 : 1;
  const diff = actual === null ? 0 : sign * actual - account.balance;
  const cats = active(catalog.value.categories).filter(
    c => c.kind === (diff < 0 ? 'EXPENSE' : 'INCOME') && !BOOKKEEPING_CATEGORIES.includes(c.name),
  );

  const save = async () => {
    if (actual === null) return;
    const ok = await persist(() =>
      accountApi.checkBalance(account.id, { actual: sign * actual, categoryId }),
    );
    if (ok) {
      onClose();
      showToast(diff === 0 ? 'Marked as checked' : 'Balance updated');
    }
  };

  return (
    <Sheet open onClose={onClose} title={account.name}>
      <div className="mx-4 my-5">
        <div className="text-[15px] font-semibold text-muted">
          {card ? 'Centient shows as used' : 'Centient shows'}
        </div>
        <BigMoney minor={sign * account.balance} currency={cur} max={48} className="my-3" />
        {account.reconciled_at && (
          <div className="text-[14px] text-muted">
            Last checked {dateText(account.reconciled_at.slice(0, 10))}
          </div>
        )}
      </div>
      <Group>
        <AmountField
          label={card ? 'How much is used now?' : 'What does your bank app show?'}
          currency={cur}
          value={actual}
          onChange={setActual}
          autoFocus
        />
      </Group>
      {actual !== null && diff !== 0 && (
        <>
          <BlockFooter inset>
            {card
              ? `${formatMoney(Math.abs(diff), cur)} ${diff < 0 ? 'more' : 'less'} used than Centient had.`
              : `${formatMoney(Math.abs(diff), cur)} ${diff < 0 ? 'less' : 'more'} than Centient had.`}
          </BlockFooter>
          <Group
            label={diff < 0 ? 'Where did it go?' : 'Where did it come from?'}
            foot="Optional. Picking one counts it in that category's budget."
          >
            <li className="flex flex-wrap gap-2 p-3">
              {cats.map(c => (
                <Button
                  key={c.id}
                  small
                  rounded
                  inline
                  tonal={categoryId !== c.id}
                  onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
                >
                  {categoryEmoji(c.name, c.kind)} {c.name}
                </Button>
              ))}
            </li>
          </Group>
        </>
      )}
      <Block>
        <Button large rounded disabled={actual === null} onClick={save}>
          {actual !== null && diff !== 0 && !categoryId
            ? 'Skip and update'
            : diff === 0 && actual !== null
              ? 'Mark as checked'
              : 'Update'}
        </Button>
      </Block>
    </Sheet>
  );
}
