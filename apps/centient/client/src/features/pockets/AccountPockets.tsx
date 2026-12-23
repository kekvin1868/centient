// Under a lifted account card: Move money, then its pockets as cards down the page (tap one for Add money / Back to
// balance / Edit, and Activity on a goal) with a New pocket card last, and the sheets they open. Pockets live inside
// the account (like Jago's Kantong): its total is the sum of its pockets; the Main pocket is the account's free
// balance and never shows as a pocket.
import {
  ArrowsLeftRight,
  ArrowUUpLeft,
  ClockCounterClockwise,
  PencilSimple,
  Plus,
} from '@phosphor-icons/react';
import { Button } from 'konsta/react';
import { useRef, useState } from 'react';
import type { Account } from '../../../../src/repos/accounts';
import type { Envelope } from '../../../../src/repos/envelopes';
import { formatMoney } from '../../lib/format';
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { EntrySheet } from '../entries/EntrySheet';
import type { Entry } from '../entries/EntryList';
import { AddPocketSheet } from './AddPocketSheet';
import { EditPocketSheet } from './EditPocketSheet';
import { GoalActivitySheet } from './GoalActivitySheet';
import { giverFor, MoveSheet, type Move } from './MoveSheet';
import { PocketCards, type Pocket } from './PocketCards';

type Bal = Account & { balance: number };

export function AccountPockets({
  account: a,
  accounts,
  pockets,
}: {
  account: Bal;
  accounts: Bal[];
  pockets: Pocket[];
}) {
  const [move, setMove] = useState<Move | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Envelope | null>(null);
  // The goal whose Activity shows; kept while the sheet plays its exit, so a tapped entry can open after it.
  const [log, setLog] = useState<Pocket | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [entry, setEntry] = useState<Entry | null>(null);
  // The pocket whose actions show; it stays set while the sheet plays its exit. The action picked runs once the sheet
  // is gone, so the sheet it opens keeps focus.
  const [acting, setActing] = useState<Pocket | null>(null);
  const [actOpen, setActOpen] = useState(false);
  const next = useRef<(() => void) | null>(null);
  const act = (fn: () => void) => {
    next.current = fn;
    setActOpen(false);
  };
  const main = a.default_envelope_id;
  const rows = pockets.filter(p => p.id !== main);
  return (
    <section className="mt-3" aria-label={`Pockets in ${a.name}`}>
      <Button
        large
        rounded
        tonal
        onClick={() => setMove({ from: giverFor(a, pockets, null), to: null })}
      >
        <ArrowsLeftRight size={18} weight="bold" className="mr-1.5" aria-hidden="true" />
        Move money
      </Button>
      <div className="mb-4 mt-7 flex">
        <h3 className="section-title text-[17px] tracking-[0.02em]">Pockets in {a.name}</h3>
      </div>
      <PocketCards
        pockets={rows}
        colorIndex={p => pockets.indexOf(p)}
        onOpen={p => {
          setActing(p);
          setActOpen(true);
        }}
      />
      {/* The next pocket's place: a solid card, always last. With no pockets yet it also says what one is for. */}
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="panel flex w-full items-center gap-3.5 rounded-[14px] bg-raised p-3.5 text-left active:opacity-80"
      >
        <span
          className="grid size-12 shrink-0 place-items-center rounded-[10px] border border-edge bg-miku text-on-miku"
          aria-hidden="true"
        >
          <Plus size={24} weight="bold" />
        </span>
        <span className="min-w-0">
          <span className="block text-[17px] font-bold leading-tight">New pocket</span>
          {!rows.length && (
            <span className="mt-1 block text-[14px] leading-snug text-muted">
              Set money aside, like for rent or a trip.
            </span>
          )}
        </span>
      </button>
      {/* Sheets are keyed by what they show, so each opening starts from fresh state set at mount. */}
      <Sheet
        open={actOpen}
        onClose={() => setActOpen(false)}
        onClosed={() => {
          next.current?.();
          next.current = null;
        }}
        title={
          acting ? `${acting.name} · ${formatMoney(acting.balance, acting.currency_code)}` : ''
        }
      >
        {acting && (
          <Group>
            <Row
              title="Add money"
              media={<Plus size={20} weight="bold" />}
              onClick={() =>
                act(() => setMove({ from: giverFor(a, pockets, acting.id), to: acting.id }))
              }
            />
            <Row
              title="Back to balance"
              media={<ArrowUUpLeft size={20} weight="bold" />}
              onClick={() => act(() => setMove({ from: acting.id, to: main }))}
            />
            <Row
              title="Edit"
              media={<PencilSimple size={20} weight="bold" />}
              onClick={() => act(() => setEditing(acting))}
            />
            {acting.kind === 'GOAL' && (
              <Row
                title="Activity"
                media={<ClockCounterClockwise size={20} weight="bold" />}
                onClick={() =>
                  act(() => {
                    setLog(acting);
                    setLogOpen(true);
                  })
                }
              />
            )}
          </Group>
        )}
      </Sheet>
      <MoveSheet
        key={`move:${move ? `${move.from}:${move.to}` : 'none'}`}
        preset={move}
        account={a}
        pockets={pockets}
        accounts={accounts}
        onClose={() => setMove(null)}
      />
      <AddPocketSheet
        key={`add-pocket:${adding}`}
        open={adding}
        account={a}
        onClose={() => setAdding(false)}
      />
      <EditPocketSheet
        key={`edit-pocket:${editing?.id ?? 'none'}`}
        pocket={editing}
        onClose={() => setEditing(null)}
      />
      <GoalActivitySheet
        key={`goal-log:${log?.id ?? 'none'}`}
        pocket={log}
        open={logOpen}
        onClose={() => setLogOpen(false)}
        onOpen={setEntry}
      />
      <EntrySheet
        key={`entry:${entry?.id ?? 'none'}`}
        entry={entry}
        onClose={() => setEntry(null)}
      />
    </section>
  );
}
