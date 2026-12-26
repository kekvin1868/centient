// The layout every Inbox card shares (a payment, a balance check, a top-up's move), and the two pieces inside it:
// a raised row holding a picker, and a note led by a Tag.
import type { ReactNode } from 'react';
import { Tag } from '../../ui/Tag';

/**
 * The look every Inbox card shares (a payment, a balance check, a top-up's move): where it came from and the day
 * on top, the name and the amount large, a short line under them, then what to fill in and the keys.
 */
export function CardShell({
  fresh,
  tag,
  day,
  name,
  amount,
  gain,
  meta,
  keys,
  children,
}: {
  /** Arrived since the Inbox was last opened. */
  fresh?: boolean;
  tag: ReactNode;
  day: string;
  name: string;
  amount: ReactNode;
  gain?: boolean;
  meta: (string | null | undefined | false)[];
  keys: ReactNode[];
  children?: ReactNode;
}) {
  const line = meta.filter(Boolean).join(' · ');
  return (
    <li className="panel flex flex-col gap-2.5 rounded-2xl bg-white px-4 pb-4 pt-3.5 dark:bg-raised">
      <div className="flex items-center gap-2 text-[14px] text-muted">
        {fresh && <Tag tone="pink">New</Tag>}
        {tag}
        <span className="ml-auto">{day}</span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-[18px] font-bold leading-snug">{name}</span>
        <span className={`num shrink-0 text-[22px] font-extrabold ${gain ? 'text-gain' : ''}`}>
          {amount}
        </span>
      </div>
      {line && <p className="-mt-1.5 text-[15px] text-muted">{line}</p>}
      {children}
      <div className={`grid gap-2 ${keys.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {keys}
      </div>
    </li>
  );
}

export function PickRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-3 rounded-sm border border-edge bg-raised px-3 py-2.5 text-[15px]">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Callout({ tag, children }: { tag: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[15px] leading-snug">
      <span className="mt-[1px]">{tag}</span>
      <span>{children}</span>
    </p>
  );
}
