// The Inbox with its Edit and "From a project": the Inbox sheet (features/inbox) composed with the entry form
// (features/entries), so a payment can be corrected before it is added, and with the projects (features/projects) that
// money may have come from. Home downloads this the first time it opens.
import { useState } from 'react';
import { blankForm, toCommand, type LogItem } from '../features/entries/form';
import { LogSheet } from '../features/entries/LogSheet';
import { InboxSheet } from '../features/inbox/InboxSheet';
import {
  Arrived,
  PayTicked,
  PickFoot,
  PickList,
  usePicked,
} from '../features/projects/FromProject';
import { paidToast, type PaidRow } from '../features/projects/payout';
import { catalog } from '../lib/state';
import { entryApi } from '../models/entry';
import { inboxApi, type InboxItem } from '../models/inbox';
import { runningOn, useProjects } from '../models/project';
import { persist } from '../models/query';
import { Sheet } from '../ui/Sheet';
import { showToast } from '../ui/Toast';

/** The entry form filled with what the Inbox item holds; whatever it lacks stays empty for the owner. */
const formOf = (item: InboxItem): LogItem => ({
  key: `inbox:${item.id}`,
  text: '',
  form: {
    ...blankForm(item.date, (item.amount ?? -1) < 0 ? 'EXPENSE' : 'INCOME'),
    amount: item.amount === null ? null : Math.abs(item.amount),
    accountId: item.accountId,
    categoryId: item.categoryId,
    merchant: item.merchant ?? '',
    note: item.note ?? '',
  },
  candidates: [],
  askAmount: false,
  askCharged: false,
  rawMerchant: '',
  suggestedMerchant: '',
});

/** The money on a card as a project's payout: tick who paid, then PAID for all of them and the card in one save. */
function CardPayout({ item, onClose }: { item: InboxItem; onClose: () => void }) {
  const { data } = useProjects();
  const picked = usePicked();
  const [paying, setPaying] = useState(false);
  const money = { amount: item.amount, on: item.date, accountId: item.accountId };
  const currency =
    catalog.value.accounts.find(a => a.id === item.accountId)?.currency_code ?? 'IDR';
  const list = runningOn(data?.items ?? [], currency, item.date);
  const save = async (rows: PaidRow[]) => {
    const payouts = rows.map(r => ({ ...r.json, projectId: r.p.id }));
    if (!(await persist(() => inboxApi.paid(item.id, payouts)))) return;
    onClose();
    showToast(paidToast(rows));
  };
  if (paying)
    return (
      <PayTicked
        list={list}
        money={money}
        picked={picked}
        onBack={() => setPaying(false)}
        onClose={onClose}
        onPaid={save}
      />
    );
  return (
    <Sheet
      open
      onClose={onClose}
      title="From which project?"
      foot={<PickFoot list={list} on={item.date} picked={picked} onNext={() => setPaying(true)} />}
    >
      <Arrived money={money} currency={currency} />
      <PickList list={list} on={item.date} picked={picked} />
    </Sheet>
  );
}

export function Inbox({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [editing, setEditing] = useState<InboxItem | null>(null);
  const [paid, setPaid] = useState<InboxItem | null>(null);

  const save = async (edited: LogItem) => {
    const made = toCommand(edited.form);
    if (!editing || 'error' in made) return;
    const { command, extra } = made;
    const added = await persist(async () => {
      await inboxApi.add(editing.id, command);
      // A split covered from another account is a second entry of its own (see entries/form `toCommand`).
      if (extra?.length) await entryApi.record({ commands: extra });
    });
    if (!added) return;
    setEditing(null);
    showToast('Added');
  };

  return (
    <>
      <InboxSheet
        open={open && !editing && !paid}
        onClose={onClose}
        onEdit={setEditing}
        onProject={setPaid}
      />
      {paid && (
        <CardPayout key={`inbox-paid:${paid.id}`} item={paid} onClose={() => setPaid(null)} />
      )}
      {editing && (
        <LogSheet
          key={`inbox-edit:${editing.id}`}
          item={formOf(editing)}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </>
  );
}
