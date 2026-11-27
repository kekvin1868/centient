// Home (UI round U6): its own green PAYOUTS box under Coming up, for project payouts due within 7 days or late.
// Bills' Coming up stays money going out; a tap here opens the Projects tab. Hidden when none.
import { useQuery } from '@tanstack/react-query';
import { formatMoney } from '../../lib/format';
import { daysBetween } from '../../models/dates';
import { dayShort, projectQueries } from '../../models/project';

const AHEAD = 7;

export function Payouts({ onOpen }: { onOpen: () => void }) {
  const { data } = useQuery(projectQueries.list());
  if (!data) return null;
  const due = data.items
    .filter(p => p.current && daysBetween(data.today, p.current.dueOn) <= AHEAD)
    .sort((a, b) => a.current!.dueOn.localeCompare(b.current!.dueOn));
  if (!due.length) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mx-4 mt-3 flex w-[calc(100%-2rem)] flex-col gap-1.5 rounded-md border-2 border-[#2f9d57] bg-[#e3eedd] p-3 text-left text-[#1a1712] active:opacity-70 dark:bg-[#10261a] dark:text-[#e6dcc0]"
    >
      <span className="text-[13px] tracking-wide">PAYOUTS · {due.length}</span>
      {due.map(p => {
        const r = p.current!;
        return (
          <span key={p.id} className="flex items-center justify-between gap-2 text-[15px]">
            <span className="flex items-center gap-2 truncate">
              {p.name}
              {r.lateDays > 0 ? (
                <span className="bg-warn px-1 text-[12px] text-on-tone">LATE {r.lateDays}D</span>
              ) : (
                <span className="text-[13px] opacity-75">· {dayShort(r.dueOn)}</span>
              )}
            </span>
            <span className="font-bold tabular-nums text-[#1f6e3c] dark:text-[#4fd67a]">
              ~+{formatMoney(r.expected, p.currency)}
            </span>
          </span>
        );
      })}
    </button>
  );
}
