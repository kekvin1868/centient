// An account's pockets as small cards to pick from: color, name and the money left in each. The picked one is solid.
// Main counts as "none picked" (null), so its money goes where the account's new money goes. Under the log box
// (`scroll`: one row, so the cards you type stay in view above the keyboard), in the receipt and in Paid back.
import { useEffect, useRef, type CSSProperties } from 'react';
import { formatMoney } from '../../lib/format';
import { pocketColor } from '../../lib/pocketColors';
import { useBalances } from '../../models/useWaiting';
import type { Envelope } from '../../models/workspace';

export function PocketPicker({
  label,
  pockets,
  mainId,
  value,
  scroll,
  onChange,
}: {
  label: string;
  pockets: Envelope[];
  mainId: string | null;
  value: string | null;
  scroll?: boolean;
  onChange: (pocket: string | null) => void;
}) {
  const { data } = useBalances();
  const row = useRef<HTMLDivElement>(null);
  const picked = value ?? mainId;
  // A picked card that is cut off at the side slides into view; one already in view stays under the finger. Only the
  // row moves: scrollIntoView could move the page too.
  useEffect(() => {
    const box = row.current;
    const card = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!scroll || !box || !card) return;
    const left = card.offsetLeft - 20; // the row's own side padding
    const right = card.offsetLeft + card.offsetWidth + 20 - box.clientWidth;
    if (box.scrollLeft > left) box.scrollLeft = left;
    else if (box.scrollLeft < right) box.scrollLeft = right;
  }, [scroll, picked, data]);
  return (
    <div
      ref={row}
      className={scroll ? 'pocket-row' : 'flex flex-wrap gap-2'}
      role="group"
      aria-label={label}
    >
      {pockets.map((e, i) => {
        const balance = data?.envelopes.find(b => b.id === e.id)?.balance;
        return (
          <button
            key={e.id}
            type="button"
            aria-pressed={e.id === picked}
            onClick={() => onChange(e.id === mainId ? null : e.id)}
            className={`pocket-pick active:opacity-70 ${scroll ? 'max-w-[220px] shrink-0' : 'grow'}`}
            style={{ '--pocket': pocketColor(e.color, i, e.id === mainId) } as CSSProperties}
          >
            <span className="line-clamp-2 break-words text-[15px] font-bold leading-tight">
              {e.name}
            </span>
            {balance !== undefined && (
              <span className="num block text-[14px] leading-tight">
                {formatMoney(balance, e.currency_code)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
