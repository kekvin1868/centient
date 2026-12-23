// One screen's frame: the scroll area above the tab bar, with the screen's large title when it has one, and an
// optional control at the title's far right (Insights' `?`). A page inside a screen (see useSubPage) passes
// `back`: a key above the title, and the frame comes in from the right; the screen it goes back to (`returned`)
// comes in from the left.
import type { ReactNode } from 'react';

/** The key back out of a page inside a screen; `label` names where it goes ("Bills"). */
export type Back = { label: string; onBack: () => void };

export function Page({
  title,
  action,
  back,
  returned,
  big,
  children,
}: {
  title?: string;
  action?: ReactNode;
  back?: Back;
  returned?: boolean;
  /** Text 3px bigger (`.bigger` in styles.css): Home and Money. */
  big?: boolean;
  children?: ReactNode;
}) {
  return (
    <main
      className={`screen ${big ? 'bigger' : ''} ${back ? 'fx-in-right' : returned ? 'fx-in-left' : ''}`}
    >
      {back && (
        <button
          type="button"
          aria-label={`Back to ${back.label}`}
          className="ml-4 min-h-11 pr-6 text-[14px] uppercase text-muted active:opacity-60"
          onClick={back.onBack}
        >
          ‹ {back.label}
        </button>
      )}
      {title &&
        (action ? (
          <div className="flex items-center justify-between gap-3 pr-4">
            <h1 className="screen-title">{title}</h1>
            {action}
          </div>
        ) : (
          <h1 className="screen-title">{title}</h1>
        ))}
      {children}
    </main>
  );
}
