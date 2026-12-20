// Small drawings of the iPhone screens a person meets while connecting their phone (Settings → Auto-log payments),
// so each step is a picture of what to tap rather than a paragraph. They stack one under another, each under its instruction. The part to tap glows in the app's teal.
import type { ReactNode } from 'react';

function Phone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure
      aria-hidden="true"
      className="mx-auto w-full max-w-[240px] rounded-[26px] border-2 border-ink bg-white p-2.5 shadow-[0_3px_0_var(--lip)] dark:bg-raised-2"
    >
      <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-ink/80" />
      <p className="mb-2 px-1 text-[13px] font-bold">{title}</p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </figure>
  );
}

/** One line on the drawn screen; `tap` makes it glow as the thing to tap or fill. */
function Line({ children, tap }: { children: ReactNode; tap?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13px] ${tap ? 'bg-miku text-on-miku ring-2 ring-miku ring-offset-1' : 'bg-raised/70 dark:bg-raised'}`}
    >
      {children}
    </div>
  );
}

const Box = ({ on }: { on: boolean }) => (
  <span className="text-[15px] leading-none">{on ? '☑' : '☐'}</span>
);

/** Add, screen 1: the page the link opens in Shortcuts. A shortcut that asks a question offers "Set Up Shortcut". */
export function AddShortcutPic() {
  return (
    <Phone title="Shortcuts">
      <div className="flex flex-col items-center gap-1.5 py-1">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-miku text-[20px]">
          ⚡
        </span>
        <span className="text-center text-[13px] font-bold leading-tight">Send to Centient</span>
      </div>
      <Line tap>
        <span className="mx-auto text-center font-bold leading-tight">Set Up Shortcut</span>
      </Line>
      <p className="text-center text-[12px] text-muted">Don't Add</p>
    </Phone>
  );
}

/** Same iPhone, screen 1: pressing and holding the shortcut in Shortcuts brings up its menu, with Edit. */
export function HoldEditPic() {
  return (
    <Phone title="Shortcuts">
      <Line>⚡ Send to Centient</Line>
      <Line tap>
        <span>Edit</span>
      </Line>
      <Line>
        <span>Share</span>
      </Line>
    </Phone>
  );
}

/** Add, screen 2 (or the shortcut's first box, when edited): the one setup code to paste. */
export function PasteCodePic({ edit }: { edit?: boolean }) {
  return (
    <Phone title={edit ? 'Edit' : 'Set Up'}>
      <p className="px-1 text-[12px] text-muted">Setup code</p>
      <Line tap>
        <span>Paste</span>
      </Line>
      <Line>
        <span className="mx-auto text-center leading-tight">{edit ? 'Done' : 'Add Shortcut'}</span>
      </Line>
    </Phone>
  );
}

/** Step "Make the automation": Automation → + → Notification, the apps ticked, run at once, the shortcut. */
export function AutomationPic({ apps, fresh }: { apps: string[]; fresh?: string }) {
  return (
    <Phone title="Automation  +">
      <Line>🔔 Notification</Line>
      {apps.map(a => (
        <Line key={a} tap={!fresh || a === fresh}>
          <span>{a}</span>
          <Box on />
        </Line>
      ))}
      {!fresh && (
        <>
          <Line tap>
            <span>Run Immediately</span>
            <Box on />
          </Line>
          <Line tap>⚡ Send to Centient</Line>
        </>
      )}
    </Phone>
  );
}
