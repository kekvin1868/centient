// A wide keycap button for a card's actions (a project's PAID / WITHDRAW, an Inbox card's Add / Edit): raised on
// the app's beige, the one main action filled with the app's accent like every big primary button (teal, never
// pink: pink means overspent or delete). `keyStyle` is the same look for what can't be a Key: a link, or a button
// with an icon (Connect iPhone's "Add to Shortcuts", "Copy").

/** `card`: a row of keys on a card. `sheet`: a sheet's full-width step buttons. `small`: a key inside a line of text. */
const SIZE = {
  card: 'px-2 py-3 text-[15px]',
  sheet: 'px-3 py-3 text-[16px]',
  small: 'px-2.5 py-1.5 text-[14px]',
} as const;

/** The keycap look: `main` = the one teal action of a screen; `danger` = a delete, pink; disabled ones fade and can't
 * be pressed. */
export const keyStyle = ({
  main = false,
  danger = false,
  size = 'card',
}: { main?: boolean; danger?: boolean; size?: keyof typeof SIZE } = {}) =>
  `panel flex items-center justify-center gap-2 rounded-sm active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:opacity-40 ${SIZE[size]} ${danger ? 'bg-pink font-bold text-white' : main ? 'bg-miku text-on-miku' : 'bg-raised text-ink dark:bg-raised-2'}`;

export function Key({
  label,
  onClick,
  main,
  danger,
  disabled,
  aria,
}: {
  label: string;
  onClick?: () => void;
  main?: boolean;
  danger?: boolean;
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
      className={`${keyStyle({ main, danger })} min-w-0 flex-1`}
    >
      {label}
    </button>
  );
}
