// Edit an account: name, type, limit, statement and bill days (credit card / pay later), where new money goes, currency (only
// before it has entries); hide it, or delete it with its entries (hide is offered when something still needs it).
import { Block, BlockFooter, Button } from 'konsta/react';
import { useRef, useState } from 'react';
import type { Account } from '../../../../src/repos/accounts';
import { ACCOUNT_KINDS, dayLabel, MONTH_DAYS } from '../../lib/format';
import { attempt, errorText } from '../../lib/run';
import { active, catalog } from '../../lib/state';
import { ConfirmSheet } from '../../ui/ConfirmSheet';
import { AmountField } from '../../ui/AmountField';
import { InputRow, PickerRow } from '../../ui/Fields';
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { CurrencyPicker } from '../../ui/CurrencyPicker';
import { isCard } from '../../../../src/domain/recurring';
import { accountApi, cantSave, toAccountKind } from '../../models/account';
import type { RowPatch } from '../../models/api';
import { entryQueries } from '../../models/entry';
import { queryClient, persist } from '../../models/query';

export function EditAccountSheet({
  account: a,
  onClose,
}: {
  account: Account | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(a?.name ?? '');
  const [defaultPocket, setDefaultPocket] = useState<string | null>(a?.default_envelope_id ?? null);
  const [currency, setCurrency] = useState(a?.currency_code ?? 'IDR');
  const [kind, setKind] = useState(toAccountKind(a?.kind));
  const [dueDay, setDueDay] = useState<string | null>(a?.due_day ? String(a.due_day) : null);
  const [statementDay, setStatementDay] = useState<string | null>(
    a?.statement_day ? String(a.statement_day) : null,
  );
  const [limit, setLimit] = useState<number | null>(a?.credit_limit ?? null);
  // The dialog over the sheet: delete it? Or, refused because something still needs it: hide it instead?
  const [ask, setAsk] = useState<{ message: string; hide?: boolean } | null>(null);
  const deleting = useRef(false);
  if (!a) return null;
  // Old names are saved for every account; only people tabs list them for now.
  const formerly =
    a.kind === 'IOU' ? (catalog.value.accounts.find(x => x.id === a.id)?.formerNames ?? []) : [];
  const billed = isCard(kind);
  // A card / pay later can't lose its limit or bill days: without them it has no bill.
  const missing = cantSave({ name, card: billed, limit, days: [statementDay, dueDay] });
  const patch = async (json: RowPatch, done: string) => {
    if (!(await persist(() => accountApi.update(a.id, json)))) return;
    onClose();
    showToast(done);
  };
  const save = () =>
    patch(
      {
        name: name.trim(),
        default_envelope_id: defaultPocket,
        due_day: billed && dueDay ? Number(dueDay) : null,
        statement_day: billed && statementDay ? Number(statementDay) : null,
        credit_limit: billed && limit ? limit : null,
        ...(currency !== a.currency_code ? { currency_code: currency } : {}),
        ...(kind !== a.kind ? { kind } : {}),
      },
      'Saved',
    );
  const askDelete = () =>
    attempt(async () => {
      const page = (await queryClient.fetchInfiniteQuery(entryQueries.list({ account: a.id }, 200)))
        .pages[0];
      const n = page.items.length;
      setAsk({
        message:
          n === 0
            ? `Delete ${a.name}? It has no entries.`
            : `Delete ${a.name} and its ${page.nextCursor ? `${n}+` : n} entr${n === 1 ? 'y' : 'ies'}? Balances and Pockets update to match.`,
      });
    });
  const hide = () => patch({ archived: true }, 'Hidden. Find it under Hidden to show it again.');
  const remove = async () => {
    if (deleting.current) return;
    deleting.current = true;
    const done = await persist(
      () => accountApi.remove(a.id),
      undefined,
      (e: Error & { code?: string }) => {
        const inUse = e.code === 'ACCOUNT_IN_USE';
        setAsk(inUse ? { message: e.message, hide: true } : null);
        if (!inUse) showToast(errorText(e));
      },
    );
    deleting.current = false;
    if (!done) return;
    onClose();
    showToast('Account deleted');
  };

  return (
    <>
      <Sheet open={!ask} onClose={onClose} title={a.name}>
        <Group>
          <InputRow label="Name" value={name} onInput={setName} />
          {formerly.length > 0 && (
            <Row
              title="Formerly"
              sub={formerly
                .map(f => `${f.name} (until ${dayLabel(f.at.slice(0, 10), '')})`)
                .join(', ')}
            />
          )}
          {a.kind !== 'IOU' && (
            <PickerRow
              label="Type"
              value={kind}
              onChange={v => v && setKind(toAccountKind(v))}
              options={Object.entries(ACCOUNT_KINDS)
                .filter(([k]) => k !== 'IOU')
                .map(([value, label]) => ({ value, label }))}
            />
          )}
          {billed && (
            <AmountField
              label="Limit"
              value={limit}
              currency={currency}
              onChange={v => setLimit(v)}
            />
          )}
          {billed && (
            <PickerRow
              label="Bill closes on day"
              value={statementDay}
              placeholder="Pick"
              onChange={setStatementDay}
              options={MONTH_DAYS}
            />
          )}
          {billed && (
            <PickerRow
              label="Pay by day"
              value={dueDay}
              placeholder="Pick"
              onChange={setDueDay}
              options={MONTH_DAYS}
            />
          )}
          {a.kind !== 'IOU' && (
            <PickerRow
              label="New money goes to"
              value={defaultPocket}
              placeholder="Main"
              options={active(catalog.value.envelopes)
                .filter(e => e.account_id === a.id)
                .map(e => ({ value: e.id, label: e.name }))}
              onChange={v => v && setDefaultPocket(v)}
            />
          )}
          <CurrencyPicker value={currency} onChange={setCurrency} />
        </Group>
        <BlockFooter inset>
          Currency can change until the first entry. Changing to or from a card or pay later needs
          no entries and no pockets.
        </BlockFooter>
        <Block className="flex flex-col gap-2.5">
          <Button large rounded disabled={Boolean(missing)} onClick={save}>
            {missing ?? 'Save'}
          </Button>
          <Button large rounded tonal onClick={hide}>
            Hide this account
          </Button>
          <Button large rounded tonal className="k-color-brand-red" onClick={askDelete}>
            Delete account
          </Button>
        </Block>
      </Sheet>
      <ConfirmSheet
        open={Boolean(ask)}
        message={ask?.message ?? ''}
        confirmLabel={ask?.hide ? `Hide ${a.name}` : 'Delete account'}
        onCancel={() => setAsk(null)}
        onConfirm={ask?.hide ? hide : remove}
      />
    </>
  );
}
