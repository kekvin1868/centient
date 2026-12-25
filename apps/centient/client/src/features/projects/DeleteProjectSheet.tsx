// Delete a project, with the money still in it shown on its way out (owner, 2026-12-24). New money goes back to the
// account it came from, no question. A project that was already running came from no account, so it asks where the
// money goes, or that it never came back. An empty (closed) project only leaves the list. Shares always stay.
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { persist } from '../../models/query';
import { projectApi, type Project } from '../../models/project';
import { Key } from '../../ui/Key';
import { Sheet } from '../../ui/Sheet';
import { AccountChoices, AccountFace, ChoiceTile } from '../accounts/AccountTile';
import { Plant, stageOf } from './Plant';
import { useAccountOptions } from './useAccountOptions';

const NOWHERE = 'nowhere';

export function DeleteProjectSheet({
  p,
  look,
  open,
  onClose,
  onDeleted,
}: {
  p: Project;
  look: string;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const accounts = useAccountOptions(p.currency);
  // Gone or hidden since: then it is asked too, like a project already running.
  const source = accounts.find(a => a.value === p.fromId);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const held = Math.max(0, p.balance);
  const to = held ? (source?.value ?? picked) : NOWHERE;
  // Past rounds typed in count too: their share reached you before the project was added here.
  const paid = p.rounds.filter(r => r.paidOn).length;
  const money = (n: number) => formatMoney(n, p.currency);

  const remove = async () => {
    if (!to || busy) return;
    setBusy(true);
    const done = await persist(() => projectApi.remove(p.id, to === NOWHERE ? null : to));
    setBusy(false);
    if (done) onDeleted();
  };

  return (
    <Sheet open={open} onClose={onClose} title={`Delete ${p.name}?`}>
      <div className={`${look} flex flex-col px-4 pt-4`}>
        <div className="panel halftone relative flex items-center gap-3 rounded-md bg-[var(--proj)] p-2.5 text-on-violet">
          <Plant stage={stageOf(p)} size={48} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-[17px]">{p.name}</span>
            <b className="money text-[22px] font-bold tabular-nums">{money(held)}</b>
          </span>
        </div>
        {held > 0 && (
          <>
            <span aria-hidden="true" className="py-1 text-center text-[20px] leading-none">
              ▼
            </span>
            {source ? (
              <>
                <p className="mb-2 text-[17px] font-bold">Goes back to</p>
                <div className="flex min-h-14 items-center gap-2.5 rounded-md border-2 border-ink bg-raised px-2.5 py-2">
                  <AccountFace o={source} plus={held} />
                </div>
              </>
            ) : (
              <>
                <p className="mb-2 text-[17px] font-bold">Where does the money go?</p>
                <AccountChoices
                  label="Where does the money go?"
                  value={picked}
                  options={accounts}
                  plus={held}
                  onChange={setPicked}
                >
                  <ChoiceTile dashed on={picked === NOWHERE} onPick={() => setPicked(NOWHERE)}>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[17px] font-bold">Nowhere</span>
                      <span className="text-[14px]">No balance changes</span>
                    </span>
                  </ChoiceTile>
                </AccountChoices>
              </>
            )}
          </>
        )}
        <p className="mt-3 text-[15px]">
          {p.earned > 0
            ? `You keep the ${money(p.earned)} it earned in ${paid} round${paid === 1 ? '' : 's'}. It still counts in your Projects total.`
            : 'This removes its rounds too.'}
        </p>
        {/* Stuck to the bottom: with many accounts the list scrolls under it. */}
        <div className="sticky -bottom-4 -mx-4 mt-2 flex gap-2 bg-[var(--n-bg)] px-4 pb-5 pt-2">
          <Key label="KEEP IT" onClick={onClose} />
          <Key
            label={to ? 'DELETE' : 'PICK ONE'}
            danger={Boolean(to)}
            disabled={!to || busy}
            onClick={remove}
          />
        </div>
      </div>
    </Sheet>
  );
}
