// Small drawings of the iPhone screens a person meets while connecting their phone (Settings → Auto-log payments),
// so each step is a picture of what to tap rather than a paragraph. The part to tap glows in the app's teal.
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

/** Step "Add the shortcut": the page the link opens. */
export function AddShortcutPic() {
  return (
    <Phone title="Shortcuts">
      <Line>⚡ Send to Centient</Line>
      <Line tap>
        <span className="mx-auto font-bold">Add Shortcut</span>
      </Line>
    </Phone>
  );
}

/** Step "Paste your keys": the two questions the shortcut asks when added (or its two fields, when edited). */
export function PasteKeysPic({ edit }: { edit?: boolean }) {
  return (
    <Phone title={edit ? 'Send to Centient · Edit' : 'Set up Send to Centient'}>
      <Line tap>
        <span>Gate key</span>
        <span>paste</span>
      </Line>
      <Line tap>
        <span>Your key</span>
        <span>paste</span>
      </Line>
      <Line>
        <span className="mx-auto">{edit ? 'Done' : 'Add Shortcut'}</span>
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
