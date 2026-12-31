// The full entry form for one card (tap a card, or the pencil key with nothing typed).
import { Block, Button } from 'konsta/react';
import { useState, type ReactNode } from 'react';
import { Sheet } from '../../ui/Sheet';
import { EntryForm } from './EntryForm';
import { toCommand, type Form, type LogItem } from './form';
import { useLimitGate } from './limitGate';

/** What a screen adds to a Received entry: a question under the type switch, and what one of its answers shows instead. */
export type IncomeChoice = { choice: ReactNode; instead?: { body: ReactNode; foot: ReactNode } };

export function LogSheet({
  item,
  open = true,
  onClose,
  onSave,
  income,
}: {
  item: LogItem | null;
  /** False while a sheet of the screen's own is on top: what was typed is kept. */
  open?: boolean;
  onClose: () => void;
  onSave: (i: LogItem) => unknown;
  income?: (form: Form) => IncomeChoice | null;
}) {
  const [form, setForm] = useState<Form | null>(item?.form ?? null);
  const { gate, sheet } = useLimitGate();
  if (!item || !form) return null;
  const r = toCommand(form);
  const extra = form.type === 'INCOME' ? income?.(form) : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={item.text ? 'Check entry' : 'New entry'}
      foot={extra?.instead?.foot}
    >
      <EntryForm
        form={form}
        onChange={setForm}
        choice={extra?.choice}
        instead={extra?.instead?.body}
      />
      {!extra?.instead && (
        <Block>
          <Button
            large
            rounded
            disabled={'error' in r}
            onClick={() =>
              void gate([form], ([f]) => {
                setForm(f);
                onSave({ ...item, askAmount: false, askCharged: false, askEach: false, form: f });
              })
            }
          >
            {'error' in r ? r.error : 'Log it'}
          </Button>
        </Block>
      )}
      {sheet}
    </Sheet>
  );
}
