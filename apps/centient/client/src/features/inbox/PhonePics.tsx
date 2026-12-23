// The iPhone screens a person meets while connecting their phone (Settings → Auto-log payments), each right under
// the step that leads to it, so a step is a picture of what to tap rather than a paragraph.
// - Real screenshots (`Shot`, files in ./shots) for every Connect iPhone step, so a person sees Apple's screens exactly.
// - A drawn screen (`Phone` + `Line`, the part to tap glows teal) for AutoLog's "Also add", which names the app.
import type { ReactNode } from 'react';
import app from './shots/app.webp';
import body from './shots/body.webp';
import edit from './shots/edit.webp';
import hold from './shots/hold.webp';
import library from './shots/library.webp';
import notification from './shots/notification.webp';
import paste from './shots/paste.webp';
import run from './shots/run.webp';
import setup from './shots/setup.webp';

function Phone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure
      aria-hidden="true"
      className="mx-auto w-full max-w-[240px] rounded-[26px] border-2 border-ink bg-white p-2.5 shadow-[0_3px_0_var(--lip)] dark:bg-raised-2"
    >
      <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-ink/80" />
      <p className="mb-2 px-1 text-[14px]">{title}</p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </figure>
  );
}

/** One line on the drawn screen; `tap` makes it glow as the thing to tap or fill. */
function Line({ children, tap }: { children: ReactNode; tap?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[14px] ${tap ? 'bg-miku text-on-miku ring-2 ring-miku ring-offset-1' : 'bg-raised/70 dark:bg-raised'}`}
    >
      {children}
    </div>
  );
}

/** AutoLog's "Also add": the apps the automation listens to; `fresh` = the one still to add, the only one that glows. */
export function AppsPic({ apps, fresh }: { apps: string[]; fresh?: string }) {
  return (
    <Phone title="When I receive a notification from">
      {apps.map(a => (
        <Line key={a} tap={!fresh || a === fresh}>
          {a}
        </Line>
      ))}
      <Line tap={Boolean(fresh)}>+</Line>
    </Phone>
  );
}

/** Every shot is cropped from the owner's iPhone (iOS 27) to this width, in the file's own pixels. */
const SHOT_WIDTH = 409;

/**
 * Each real screenshot: its file, its height, and the one thing to tap (in the file's pixels), which gets the pink
 * ring. Heights are the files' own, so nothing jumps while they load.
 */
const SHOTS = {
  /** Same iPhone, screen 1: holding the shortcut in All Shortcuts brings up its menu (a tap would run it). */
  hold: { src: hold, height: 352, tap: { x: 160, y: 152, w: 226, h: 42 } },
  /** Same iPhone, screen 2 (shot with the box emptied: a real code is a password): the code lives in the Text box. */
  edit: { src: edit, height: 460, tap: { x: 17, y: 236, w: 374, h: 126 } },
  /** Add, screen 1 (empty middle cut out at a dashed line): a shortcut that asks a question offers Set Up Shortcut. */
  setup: { src: setup, height: 530, tap: { x: 20, y: 458, w: 369, h: 52 } },
  /** Add, screen 2 (middle cut out): the setup code question, left empty (a real code is a password). */
  paste: { src: paste, height: 450, tap: { x: 6, y: 194, w: 397, h: 72 } },
  /** Automation, screen 1: Shortcuts' first page. People land one level deeper, in All Shortcuts. */
  library: { src: library, height: 365, tap: { x: 18, y: 302, w: 374, h: 50 } },
  /** Automation, screen 2: the editor's Automation list; Notification is the last of Apps. */
  notification: { src: notification, height: 390, tap: { x: 18, y: 322, w: 374, h: 60 } },
  /** Automation, screen 3: the new trigger, still asking for an App. */
  app: { src: app, height: 235, tap: { x: 78, y: 148, w: 54, h: 36 } },
  /** Automation, screen 4: both apps added, and the shortcut it runs. */
  run: { src: run, height: 295, tap: { x: 100, y: 224, w: 194, h: 38 } },
  /** Automation, screen 5: the notification's Body handed to the shortcut (iOS hands it nothing by default). */
  body: { src: body, height: 540, tap: { x: 24, y: 488, w: 361, h: 48 } },
} as const;

/**
 * One real screenshot of Shortcuts with a pink ring (the app's ◆ cursor colour, which reads on Apple's white) on the
 * thing to tap. The step above it names what to tap, so the picture is decoration for screen readers. Dimmed a
 * little in dark mode so Apple's white doesn't glare.
 */
export function Shot({ of }: { of: keyof typeof SHOTS }) {
  const { src, height, tap } = SHOTS[of];
  const across = (px: number) => `${(px / SHOT_WIDTH) * 100}%`;
  const down = (px: number) => `${(px / height) * 100}%`;
  return (
    <div className="relative mx-auto w-full max-w-[240px] overflow-hidden rounded-[18px] border-2 border-ink shadow-[0_3px_0_var(--lip)]">
      <img
        src={src}
        width={SHOT_WIDTH}
        height={height}
        alt=""
        loading="lazy"
        className="block w-full dark:brightness-90"
      />
      <span
        aria-hidden="true"
        className="absolute rounded-lg border-[3px] border-pink"
        style={{ left: across(tap.x), top: down(tap.y), width: across(tap.w), height: down(tap.h) }}
      />
    </div>
  );
}
