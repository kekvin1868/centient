// A wide keycap button for a card's actions (a project's PAID / WITHDRAW, an Inbox card's Add / Edit): raised on
// the app's beige, the one main action filled with the app's accent like every big primary button (teal, never
// pink: pink means overspent or delete).
export function Key({
  label,
  onClick,
  main,
  disabled,
  aria,
}: {
  label: string;
  onClick?: () => void;
  main?: boolean;
  disabled?: boolean;
  /** A longer name for screen readers when the label alone is unclear ("Add warteg Mamoka"). */
  aria?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={aria}
      className={`panel min-w-0 flex-1 rounded-sm px-2 py-3 text-[15px] ${main ? 'bg-miku text-on-miku' : 'bg-raised text-ink dark:bg-raised-2'} ${disabled ? 'opacity-40' : 'active:translate-y-[2px] active:shadow-none'}`}
    >
      {label}
    </button>
  );
}
