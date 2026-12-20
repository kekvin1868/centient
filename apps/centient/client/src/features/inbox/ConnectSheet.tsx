// Connect iPhone (Settings → Auto-log payments): the steps that let a person's iPhone send their payment banners.
// Opening it makes the person's key (any key before stops). One step per screen under 8-bit checkpoints:
// where payments go → add the shortcut (one tap copies the setup code and opens it in Shortcuts, which asks for
// that code while adding) → make the automation. Same phone again: copy the new code and paste it into the
// shortcut already there (re-adding it would make a second copy the automation doesn't use).
// No shortcut link on the server yet → no steps at all, only "not ready": there is nothing a person could do.
import { ArrowSquareOut, Copy, HourglassMedium, Info } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { errorText } from '../../lib/run';
import { everyday } from '../../lib/state';
import { BANNER_APPS } from '../../models/inbox';
import { phoneApi, phoneQueries, setupCode, type Connection } from '../../models/phone';
import { queryClient } from '../../models/query';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { AppPickers } from './AppPickers';
import { AddShortcutPic, AutomationPic, HoldEditPic, PasteCodePic } from './PhonePics';

const PRESS = 'active:translate-y-[2px] active:shadow-none';
const MAIN = `panel flex items-center justify-center gap-2 rounded-sm bg-miku px-3 py-3 text-[16px] text-on-miku ${PRESS}`;
const QUIET = `panel flex items-center justify-center gap-2 rounded-sm bg-raised px-3 py-3 text-[16px] ${PRESS}`;

/** `action`: the step has its own main button, so Next steps back to a quiet one (one teal button per screen). */
type Stage = { short: string; title: string; body: ReactNode; action?: boolean };

/** 8-bit checkpoints across the top: done ✓ in teal, this one a pink ◆, later ones empty; tap one to go there. */
function Checkpoints({
  stages,
  at,
  onPick,
}: {
  stages: Stage[];
  at: number;
  onPick: (i: number) => void;
}) {
  return (
    <nav aria-label="Steps" className="flex flex-col gap-2 px-4 pt-4">
      <p className="text-[13px] text-muted">
        STEP <span className="num">{at + 1}</span>/<span className="num">{stages.length}</span>
      </p>
      <ol className="flex">
        {stages.map((s, i) => (
          <li key={s.short} className="relative flex flex-1 flex-col items-center">
            {i < stages.length - 1 && (
              // The rail to the next checkpoint: solid once this one is done, dashed while still ahead.
              <span
                aria-hidden="true"
                className={`absolute top-[10px] left-1/2 w-full border-t-[3px] ${i < at ? 'border-miku' : 'border-dashed border-edge'}`}
              />
            )}
            <button
              type="button"
              aria-current={i === at ? 'step' : undefined}
              aria-label={`Step ${i + 1}: ${s.title}`}
              onClick={() => onPick(i)}
              className={`relative z-[1] flex h-6 w-6 items-center justify-center border-2 border-ink text-[13px] leading-none ${
                i < at ? 'bg-miku text-on-miku' : i === at ? 'bg-pink text-white' : 'bg-raised'
              }`}
            >
              {i < at ? '✓' : i === at ? '◆' : ''}
            </button>
            <span className={`mt-1 text-[12px] ${i === at ? 'text-ink' : 'text-muted'}`}>
              {s.short}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A quiet aside under a step's title: an icon says it is background, not something to do. */
function Aside({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2.5 rounded-sm bg-raised-2 px-3 py-2.5 text-[14px] leading-snug">
      <Info size={18} weight="bold" className="mt-[1px] shrink-0 text-muted" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** A rule with a label in its middle: everything below happens in that app, not in Centient. */
function InApp({ name }: { name: string }) {
  return (
    <p className="flex items-center gap-3 pt-2 text-[13px] text-muted">
      <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-edge" />
      Then, in {name}
      <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-edge" />
    </p>
  );
}

/** One numbered instruction with the phone screen it lands on right under it: the guide reads top to bottom,
 * instruction first, picture second, the same way step 3's list does. */
function Shot({ n, caption, children }: { n: number; caption: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-2">
      <p className="flex items-start gap-2 text-[15px] leading-snug">
        <span className="num flex h-5 w-5 shrink-0 items-center justify-center border-2 border-ink text-[12px]">
          {n}
        </span>
        {caption}
      </p>
      {children}
    </li>
  );
}

const copyText = (code: string) =>
  navigator.clipboard.writeText(code).then(
    () => true,
    () => false,
  );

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
          className={`${QUIET} px-2.5 py-1.5 text-[14px]`}
          onClick={() =>
            copyText(code).then(ok =>
              showToast(ok ? 'Setup code copied' : "Couldn't copy. Press and hold the code."),
            )
          }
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

/** Shown instead of the steps when the server has no shortcut to hand out: nothing to do but wait. */
function NotReady({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
      <HourglassMedium size={40} weight="bold" className="text-muted" aria-hidden="true" />
      <h3 className="text-[18px]">Not ready yet</h3>
      <p className="text-[15px] text-muted">
        Connecting an iPhone opens soon. There is nothing to set up on your side yet.
      </p>
      <button type="button" className={`${QUIET} mt-2 w-full`} onClick={onClose}>
        Close
      </button>
    </div>
  );
}

export function ConnectSheet({
  open,
  again,
  onClose,
}: {
  open: boolean;
  /** A phone was connected before: offer "same iPhone" (paste the new code in) or "new iPhone" (full setup). */
  again: boolean;
  onClose: () => void;
}) {
  const [which, setWhich] = useState<'same' | 'new'>(again ? 'same' : 'new');
  const [at, setAt] = useState(0);
  const [made, setMade] = useState<Connection | null>(null);
  const top = useRef<HTMLSpanElement>(null);
  // A new step starts at its top: the sheet would otherwise keep the last step's scroll and hide the checkpoints.
  // Only the sheet's own scroller moves (scrollIntoView also scrolled the page behind it away).
  useEffect(() => {
    for (let el = top.current?.parentElement; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY !== 'visible') {
        el.scrollTop = 0;
        return;
      }
      if (el.classList.contains('n-sheet')) return;
    }
  }, [at]);
  const accounts = everyday();
  const used = BANNER_APPS.filter(a => accounts.some(x => x.provider === a.app)).map(a => a.label);

  useEffect(() => {
    if (!open) return;
    setAt(0);
    // The latest request's key wins (a development double-run makes two; only the last one works).
    let latest = true;
    phoneApi
      .connect()
      .then(
        c => latest && setMade(c),
        e => latest && showToast(errorText(e)),
      )
      .finally(() => queryClient.invalidateQueries({ queryKey: phoneQueries.all() }));
    return () => {
      latest = false;
    };
  }, [open]);

  const title = again ? 'Connect again' : 'Connect iPhone';
  if (!made)
    return (
      <Sheet open={open} onClose={onClose} title={title}>
        <p className="px-4 py-8 text-center text-[15px] text-muted">Getting your setup code…</p>
      </Sheet>
    );
  // ponytail: the link is the readiness switch; deploy.md sets it together with the gate keys.
  if (!made.shortcutLink)
    return (
      <Sheet open={open} onClose={onClose} title={title}>
        <NotReady onClose={onClose} />
      </Sheet>
    );

  const code = setupCode(made);
  // Copy first, inside the tap (iOS only lets a tap write the clipboard), then the link opens Shortcuts.
  const copyAndAdd = () => void copyText(code);

  const stages: Stage[] =
    which === 'same'
      ? [
          {
            short: 'PASTE',
            title: 'Put the new code in',
            action: true,
            body: (
              <>
                <Aside>
                  Your old code stopped working. The shortcut already on your iPhone just needs the
                  new one.
                </Aside>
                <button
                  type="button"
                  className={MAIN}
                  onClick={() =>
                    copyText(code).then(ok =>
                      showToast(
                        ok ? 'Setup code copied' : "Couldn't copy. Press and hold the code.",
                      ),
                    )
                  }
                >
                  <Copy size={20} weight="bold" aria-hidden="true" /> Copy setup code
                </button>
                <InApp name="Shortcuts" />
                <ol className="flex flex-col gap-5">
                  <Shot n={1} caption="Hold Send to Centient, tap Edit">
                    <HoldEditPic />
                  </Shot>
                  <Shot n={2} caption="Paste into Setup code, tap Done">
                    <PasteCodePic edit />
                  </Shot>
                </ol>
                <CodeAgain code={code} />
              </>
            ),
          },
        ]
      : [
          {
            short: 'PAY',
            title: 'Where do payments go?',
            body: (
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
            ),
          },
          {
            short: 'ADD',
            title: 'Add the shortcut',
            action: true,
            body: (
              <>
                <Aside>
                  Shortcuts is Apple's app for small automatic jobs. This step copies your{' '}
                  <span className="text-bad">setup code</span>.
                </Aside>
                <a
                  href={made.shortcutLink}
                  target="_blank"
                  rel="noreferrer"
                  className={MAIN}
                  onClick={copyAndAdd}
                >
                  <ArrowSquareOut size={20} weight="bold" aria-hidden="true" /> Add to Shortcuts
                </a>
                <InApp name="Shortcuts" />
                <ol className="flex flex-col gap-5">
                  <Shot n={1} caption="Tap Set Up Shortcut">
                    <AddShortcutPic />
                  </Shot>
                  <Shot n={2} caption="Paste, tap Add Shortcut">
                    <PasteCodePic />
                  </Shot>
                </ol>
                <p className="text-[15px]">Then come back here and tap Next.</p>
                <CodeAgain code={code} />
              </>
            ),
          },
          {
            short: 'AUTO',
            title: 'Run it on every payment',
            action: true,
            body: (
              <>
                <Aside>
                  An automation makes the shortcut run by itself each time a payment banner pops up.
                </Aside>
                <a href="shortcuts://" className={MAIN}>
                  <ArrowSquareOut size={20} weight="bold" aria-hidden="true" /> Open Shortcuts
                </a>
                <InApp name="Shortcuts" />
                <ol className="flex flex-col gap-2.5 text-[15px] leading-snug">
                  {[
                    'Tap Automation at the bottom, then +',
                    `Choose Notification, tick ${(used.length ? used : BANNER_APPS.map(a => a.label)).join(' and ')}`,
                    'Choose Run Immediately, then Next',
                    'Pick Send to Centient',
                  ].map((t, i) => (
                    <li key={t} className="flex items-start gap-2">
                      <span className="num flex h-5 w-5 shrink-0 items-center justify-center border-2 border-ink text-[12px]">
                        {i + 1}
                      </span>
                      {t}
                    </li>
                  ))}
                </ol>
                <AutomationPic apps={used.length ? used : BANNER_APPS.map(a => a.label)} />
              </>
            ),
          },
        ];
  const stage = stages[at] ?? stages[0]!;
  const last = at >= stages.length - 1;

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <span ref={top} aria-hidden="true" />
      {again && (
        <Segmented
          label="Which iPhone"
          value={which}
          onChange={v => {
            setWhich(v);
            setAt(0);
          }}
          options={[
            { value: 'same', label: 'Same iPhone' },
            { value: 'new', label: 'New iPhone' },
          ]}
        />
      )}
      {stages.length > 1 && <Checkpoints stages={stages} at={at} onPick={setAt} />}
      <section className="flex flex-col gap-3 px-4 py-4">
        <h3 className="section-title text-[18px]">{stage.title}</h3>
        {stage.body}
      </section>
      <div className="flex gap-3 border-t-2 border-edge px-4 py-4">
        {at > 0 && (
          <button type="button" className={`${QUIET} flex-1`} onClick={() => setAt(at - 1)}>
            ◀ Back
          </button>
        )}
        <button
          type="button"
          className={`${stage.action ? QUIET : MAIN} flex-1`}
          onClick={() => (last ? onClose() : setAt(at + 1))}
        >
          {last ? 'Done' : 'Next ▶'}
        </button>
      </div>
    </Sheet>
  );
}
