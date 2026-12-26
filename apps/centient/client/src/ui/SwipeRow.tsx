// A list row that slides left to show one action (delete a hidden pocket, remove an app, restore a notification), like
// an entry row (features/entries/EntryList). A tap on the row does the same as the swipe, and so does focusing the
// action, so nothing needs the gesture.
import type { Icon } from '@phosphor-icons/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { useSwipe } from '../lib/motion';

const ACTION = 76; // how far a row slides to show its action

export function SwipeRow({
  title,
  sub,
  trail,
  media,
  open,
  onSwipe,
  action,
}: {
  title: ReactNode;
  sub?: ReactNode;
  trail?: ReactNode;
  media?: ReactNode;
  open: boolean;
  onSwipe: (open: boolean) => void;
  /** `label` is read aloud; `danger` = pink (it takes something away), else teal. */
  action: { label: string; icon: Icon; danger?: boolean; run: () => void };
}) {
  const { drag, dragged } = useSwipe(ACTION, open, onSwipe);
  return (
    <li className="swipe-row">
      <div className="relative overflow-hidden">
        <div className="absolute inset-y-0 right-0 flex items-center pr-3">
          <button
            type="button"
            onFocus={() => onSwipe(true)}
            onClick={action.run}
            aria-label={action.label}
            className={`grid size-12 place-items-center rounded-2xl active:opacity-70 ${action.danger ? 'bg-pink text-white' : 'bg-miku text-on-miku'}`}
          >
            <action.icon size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>
        <m.div
          {...drag}
          className="relative flex min-h-14 touch-pan-y items-center gap-3 bg-ios-light-surface-1 py-2.5 pr-2 pl-4 dark:bg-ios-dark-surface-1"
        >
          <div
            className="flex min-w-0 flex-1 items-center gap-3"
            onClick={() => !dragged.current && onSwipe(!open)}
          >
            {media}
            <span className="min-w-0">
              <span className="block truncate">{title}</span>
              {sub && <span className="line-clamp-2 text-[15px] text-muted">{sub}</span>}
            </span>
          </div>
          {trail}
        </m.div>
      </div>
    </li>
  );
}
