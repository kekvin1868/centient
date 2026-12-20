// What each step of Connect iPhone says and shows; ./ConnectSheet puts them in order and moves between them.
import { ArrowSquareOut, Copy, Info } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { BANNER_APPS } from '../../models/inbox';
import { Group } from '../../ui/List';
import { showToast } from '../../ui/Toast';
import { AppPickers, appsInUse } from './AppPickers';
import { AddShortcutPic, AutomationPic, HoldEditPic, PasteCodePic } from './PhonePics';

const PRESS = 'active:translate-y-[2px] active:shadow-none';
const BUTTON = `panel flex items-center justify-center gap-2 rounded-sm ${PRESS}`;
/** The one teal button of a screen, and the quiet ones beside it. */
export const MAIN = `${BUTTON} bg-miku px-3 py-3 text-[16px] text-on-miku`;
export const QUIET = `${BUTTON} bg-raised px-3 py-3 text-[16px]`;

/** A quiet aside under a step's title: an icon says it is background, not something to do. */
function Aside({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2.5 rounded-sm bg-raised-2 px-3 py-2.5 text-[14px] leading-snug">
      <Info size={18} weight="bold" className="mt-[1px] shrink-0 text-muted" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** A dashed rule: everything below it happens in Apple's Shortcuts app, not in Centient. */
function InShortcuts() {
  const rule = <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-edge" />;
  return (
    <p className="flex items-center gap-3 pt-2 text-[13px] text-muted">
      {rule}
      Then, in Shortcuts
      {rule}
    </p>
  );
}

/** One numbered instruction, with the phone screen it lands on (if any) right under it. */
function Todo({ n, text, children }: { n: number; text: string; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-2">
      <p className="flex items-start gap-2 text-[15px] leading-snug">
        <span className="num flex h-5 w-5 shrink-0 items-center justify-center border-2 border-ink text-[12px]">
          {n}
        </span>
        {text}
      </p>
      {children}
    </li>
  );
}

/** Copies the setup code and says how it went. Async, so a browser without a clipboard (plain http) is a "no" too. */
async function copyCode(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    showToast('Setup code copied');
  } catch {
    showToast("Couldn't copy. Open “Paste didn't work?” and hold the code.");
  }
}

/** An 8-bit warning sign: a yellow pixel triangle with a dark "!", drawn on an 11×10 grid with square pixels. */
const TRIANGLE = [5, 4, 4, 3, 3, 2, 2, 1, 1, 0]
  .map((x, y) => `M${x} ${y}h${11 - 2 * x}v1h-${11 - 2 * x}z`)
  .join('');
function PixelWarn() {
  return (
    <svg
      viewBox="0 0 11 10"
      width={17}
      height={15}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="mt-0.5 shrink-0"
    >
      <path d={TRIANGLE} fill="var(--warn)" />
      <path d="M5 3h1v4h-1zM5 8h1v1h-1z" fill="var(--on-tone)" />
    </svg>
  );
}

/** The code, shown in case the copy didn't land: pressing and holding it copies it by hand. */
function CodeAgain({ code }: { code: string }) {
  return (
    <details className="text-[14px]">
      <summary className="cursor-pointer text-muted">Paste didn't work?</summary>
      <div className="mt-2 flex items-center gap-3 rounded-sm border border-edge bg-raised px-3 py-2">
        <p className="min-w-0 flex-1 truncate font-mono text-[13px] select-all">{code}</p>
        <button
          type="button"
          className={`${BUTTON} bg-raised px-2.5 py-1.5 text-[14px]`}
          onClick={() => copyCode(code)}
        >
          <Copy size={16} weight="bold" aria-hidden="true" /> Copy
        </button>
      </div>
      <p className="mt-1.5 flex items-start gap-1.5 text-muted">
        <PixelWarn />
        <span>
          Shown once only. <b className="text-bad">Renewal is required</b> if setup code is lost.
        </span>
      </p>
    </details>
  );
}

/** Same iPhone: the shortcut is there already, only its code changes. */
export function NewCodeStep({ code }: { code: string }) {
  return (
    <>
      <Aside>
        Your old code stopped working. The shortcut already on your iPhone just needs the new one.
      </Aside>
      <button type="button" className={MAIN} onClick={() => copyCode(code)}>
        <Copy size={20} weight="bold" aria-hidden="true" /> Copy setup code
      </button>
      <InShortcuts />
      <ol className="flex flex-col gap-5">
        <Todo n={1} text="Hold Send to Centient, tap Edit">
          <HoldEditPic />
        </Todo>
        <Todo n={2} text="Clear the first Text box, paste, tap Done">
          <PasteCodePic edit />
        </Todo>
      </ol>
      <CodeAgain code={code} />
    </>
  );
}

export function AccountsStep() {
  return (
    <>
      <Aside>
        Pick the account each app pays from. Centient only listens to the apps you pick.
      </Aside>
      <div className="-mx-4">
        <Group>
          <AppPickers />
        </Group>
      </div>
    </>
  );
}

export function AddStep({ code, link }: { code: string; link: string }) {
  return (
    <>
      <Aside>
        Shortcuts is Apple's app for small automatic jobs. This step copies your{' '}
        <span className="text-bad">setup code</span>.
      </Aside>
      {/* One tap does both: iOS only lets a tap write the clipboard, then the link opens Shortcuts. */}
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        className={MAIN}
        onClick={() => void copyCode(code)}
      >
        <ArrowSquareOut size={20} weight="bold" aria-hidden="true" /> Add to Shortcuts
      </a>
      <InShortcuts />
      <ol className="flex flex-col gap-5">
        <Todo n={1} text="Tap Set Up Shortcut">
          <AddShortcutPic />
        </Todo>
        <Todo n={2} text="Paste, tap Add Shortcut">
          <PasteCodePic />
        </Todo>
      </ol>
      <p className="text-[15px]">Then come back here and tap Next.</p>
      <CodeAgain code={code} />
    </>
  );
}

export function AutomationStep() {
  const used = appsInUse();
  const apps = used.length ? used : BANNER_APPS.map(a => a.label);
  return (
    <>
      <Aside>
        An automation makes the shortcut run by itself each time a payment banner pops up.
      </Aside>
      <a href="shortcuts://" className={MAIN}>
        <ArrowSquareOut size={20} weight="bold" aria-hidden="true" /> Open Shortcuts
      </a>
      <InShortcuts />
      <ol className="flex flex-col gap-2.5">
        <Todo n={1} text="Tap Automation at the bottom, then +" />
        <Todo n={2} text={`Choose Notification, tick ${apps.join(' and ')}`} />
        <Todo n={3} text="Choose Run Immediately, then Next" />
        <Todo n={4} text="Pick Send to Centient" />
      </ol>
      <AutomationPic apps={apps} />
    </>
  );
}
