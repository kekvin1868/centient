// The app's dialog: the retro NightSheet (title bar with an old Windows close button) rising from the bottom of
// the screen. Closes on the backdrop, Escape or the close button; a parent setting `open` false gets the exit
// animation too. `onClosed` runs once it is gone either way (and has handed focus back), so a sheet opened from this
// one starts after it. `foot` stays in view under the scrolling body (a running total and the button).
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NightSheet } from './night/NightSheet';
import { usePresence } from './night/tv';

type Props = {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  title?: string;
  foot?: ReactNode;
  children: ReactNode;
};

export function Sheet({ open, onClose, onClosed, title, foot, children }: Props) {
  const { mounted, gen, closed } = usePresence(open, onClose);
  // Runs after the dialog's own unmount clean-up, which hands focus back.
  const shown = useRef(mounted);
  useEffect(() => {
    if (shown.current && !mounted) onClosed?.();
    shown.current = mounted;
  }, [mounted]);
  if (!mounted) return null;
  // Portaled to <body> so no transformed screen becomes the fixed dialog's containing block.
  return createPortal(
    <NightSheet
      key={gen}
      fixed
      open={open}
      label={title ?? 'Dialog'}
      title={title ?? ''}
      className="app-sheet"
      onClose={closed}
    >
      <div className="app-sheet-body">{children}</div>
      {foot && (
        <div className="flex-none border-t-2 border-ink bg-ios-light-surface px-4 pb-4 pt-3 dark:bg-ios-dark-surface">
          {foot}
        </div>
      )}
    </NightSheet>,
    document.body,
  );
}
