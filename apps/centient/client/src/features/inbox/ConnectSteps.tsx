// What each step of Connect iPhone says and shows; ./ConnectSheet puts them in order and moves between them.
import { ArrowSquareOut, Copy, Info } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { BANNER_APPS } from '../../models/inbox';
import { keyStyle } from '../../ui/Key';
import { Group } from '../../ui/List';
import { PixelSign } from '../../ui/PixelSign';
import { Tag } from '../../ui/Tag';
import { showToast } from '../../ui/Toast';
import { AppPickers } from './AppPickers';
import { Shot } from './PhonePics';

/** The one teal button of a step. */
const MAIN = keyStyle({ main: true, size: 'sheet' });

/** The grey box both kinds of note sit in. */
const NOTE_BOX = 'rounded-sm bg-raised-2 px-3 py-2.5';

/** A quiet aside: background, not something to do (the info icon says so). */
function Aside({ children }: { children: ReactNode }) {
  return (
    <p className={`flex gap-2.5 ${NOTE_BOX} text-[14px] leading-snug`}>
      <Info size={18} weight="bold" className="mt-[1px] shrink-0 text-muted" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * A must-not-skip warning: the app's yellow tag (dark ink on yellow, 10.9:1), then the reason in plain ink. Yellow
 * stays a small tag (styles.css palette rule), never a fill or a text colour.
 */
function Warn({ tag, children }: { tag: string; children: ReactNode }) {
  return (
    <div role="note" className={`flex flex-col items-start gap-1.5 ${NOTE_BOX}`}>
      <Tag tone="warn">⚠ {tag}</Tag>
      <p className="text-[14px] leading-snug">{children}</p>
    </div>
  );
}

/** A dashed rule: everything below it happens in Apple's Shortcuts app, not in Centient. */
function InShortcuts() {
  const rule = <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-edge" />;
  return (
    <p className="flex items-center gap-3 pt-2 text-[14px] text-muted">
      {rule}
      Then, in Shortcuts
      {rule}
    </p>
  );
}

/**
 * One numbered instruction: `note` is a quiet line under its words, `children` the phone screen it lands on (or a
 * box about it), full width under both.
 */
function Todo({
  n,
  text,
  note,
  children,
}: {
  n: number;
  text: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2">
      <div className="flex items-start gap-2 text-[15px] leading-snug">
        <span className="num flex h-5 w-5 shrink-0 items-center justify-center border-2 border-ink text-[12px]">
          {n}
        </span>
        <p className="flex flex-col gap-1">
          {text}
          {note && <span className="text-[14px] text-muted">{note}</span>}
        </p>
      </div>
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

/** The code, shown in case the copy didn't land: pressing and holding it copies it by hand. */
function CodeAgain({ code }: { code: string }) {
  return (
    <details className="text-[14px]">
      <summary className="cursor-pointer py-3 text-muted">Paste didn't work?</summary>
      <div className="mt-2 flex items-center gap-3 rounded-sm border border-edge bg-raised px-3 py-2">
        <p className="min-w-0 flex-1 truncate font-mono text-[14px] select-all">{code}</p>
        <button
          type="button"
          className={`hit ${keyStyle({ size: 'small' })}`}
          onClick={() => copyCode(code)}
        >
          <Copy size={16} weight="bold" aria-hidden="true" /> Copy
        </button>
      </div>
      <p className="mt-1.5 flex items-start gap-1.5 text-muted">
        <PixelSign sign="warn" size={18} />
        <span>Shown once only. Lost it? Open Connect again for a new one.</span>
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
        <Todo n={1} text="In All Shortcuts, hold Send to Centient. Tap Edit.">
          <Shot of="hold" />
        </Todo>
        {/* iOS 27's editor has no Done: going back saves. */}
        <Todo n={2} text="In the Text box, delete the old code and paste. Tap ‹ to save.">
          <Shot of="edit" />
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
        Shortcuts is Apple's app for small automatic jobs. This button also copies your setup code.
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
          <Shot of="setup" />
        </Todo>
        <Todo n={2} text="Paste, tap Add Shortcut">
          <Shot of="paste" />
        </Todo>
      </ol>
      <p className="text-[15px]">Then come back here and tap Next.</p>
      <CodeAgain code={code} />
    </>
  );
}

/** "myBCA and OVO": the apps whose banners the server can read (readAnyBanner). */
const READABLE_APPS = new Intl.ListFormat('en', { type: 'conjunction' }).format(
  BANNER_APPS.map(a => a.label),
);

export function AutomationStep() {
  return (
    <>
      <Aside>This makes Send to Centient run by itself after every payment notification.</Aside>
      <a href="shortcuts://" className={MAIN}>
        <ArrowSquareOut size={20} weight="bold" aria-hidden="true" /> Open Shortcuts
      </a>
      <InShortcuts />
      <ol className="flex flex-col gap-5">
        <Todo n={1} text="Tap ‹ until you see Library. Tap Automation.">
          <Shot of="library" />
        </Todo>
        <Todo n={2} text="Tap +, then Edit. Tap Automation, then Notification.">
          <Shot of="notification" />
        </Todo>
        <Todo n={3} text="Tap App, pick your bank or e-wallet app. Tap + to add another.">
          <Shot of="app" />
          {/* Any other app's banner with an amount is kept a week as a miss (keepMiss): AutoLog's list. */}
          <Aside>
            Centient reads {READABLE_APPS} only. Payments from other banks show up at the bottom of
            Centient's Menu&nbsp;→&nbsp;Settings, under Not understood. Tap Add to log one.
          </Aside>
        </Todo>
        <Todo n={4} text="Search Run Shortcut and add it. Tap Shortcut, pick Send to Centient.">
          <Shot of="run" />
        </Todo>
        <Todo
          n={5}
          text="Tap › next to Send to Centient. Tap Choose Variable, pick Notification. Tap Notification again, pick Body."
        >
          <Warn tag="Don't skip">
            Without Body, Centient gets no words, so no payment ever arrives.
          </Warn>
          <Shot of="body" />
        </Todo>
        <Todo
          n={6}
          text="Tap ‹ to save."
          note="A shortcut named Run Shortcut appears in your list. Keep it: it is this automation."
        />
      </ol>
    </>
  );
}
