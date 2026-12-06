// Connect iPhone (Settings → Auto-log payments): the steps that let a person's iPhone send their payment banners,
// each a picture of the screen to tap. Opening it makes the person's key (shown only here; any key before stops).
// First time or a new phone: where payments go, add the shortcut, paste the two keys, make the automation. Same
// phone again: copy the keys and paste them into the shortcut already there (re-adding it would make a second copy
// that the automation doesn't use).
import { useEffect, useState, type ReactNode } from 'react';
import { errorText } from '../../lib/run';
import { everyday } from '../../lib/state';
import { BANNER_APPS } from '../../models/inbox';
import { gateKey, phoneApi, phoneQueries, type Connection } from '../../models/phone';
import { queryClient } from '../../models/query';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { AppPickers } from './AppPickers';
import { AddShortcutPic, AutomationPic, PasteKeysPic } from './PhonePics';

const BUTTON =
  'panel rounded-sm bg-miku px-3 py-2 text-[15px] text-on-miku active:translate-y-[2px] active:shadow-none';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 px-4 py-4">
      <h3 className="flex items-center gap-2.5 text-[18px] font-bold">
        <span className="num flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[15px] text-white dark:bg-miku dark:text-on-miku">
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** One key with a Copy button: shown shortened, copied whole. */
function CopyKey({ label, value }: { label: string; value: string | null }) {
  const copy = () =>
    value &&
    navigator.clipboard.writeText(value).then(
      () => showToast(`${label} copied`),
      () => showToast("Couldn't copy. Press and hold the key instead."),
    );
  return (
    <div className="flex items-center gap-3 rounded-sm border border-edge bg-raised px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-muted">{label}</p>
        <p className="truncate font-mono text-[14px] select-all">{value ?? 'Not set up yet'}</p>
      </div>
      {value && (
        <button type="button" className={BUTTON} onClick={copy}>
          Copy
        </button>
      )}
    </div>
  );
}

function Keys({ made }: { made: Connection | null }) {
  return (
    <>
      <CopyKey label="Gate key" value={made?.gate ? gateKey(made.gate) : null} />
      <CopyKey label="Your key" value={made?.key ?? null} />
      <p className="text-[14px] text-muted">Shown only now. Lost it? Connect again.</p>
    </>
  );
}

export function ConnectSheet({
  open,
  again,
  onClose,
}: {
  open: boolean;
  /** A phone was connected before: offer "same iPhone" (paste the new key in) or "new iPhone" (full setup). */
  again: boolean;
  onClose: () => void;
}) {
  const [which, setWhich] = useState<'same' | 'new'>(again ? 'same' : 'new');
  const [made, setMade] = useState<Connection | null>(null);
  const accounts = everyday();
  const used = BANNER_APPS.filter(a => accounts.some(x => x.provider === a.app)).map(a => a.label);

  useEffect(() => {
    if (!open) return;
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

  return (
    <Sheet open={open} onClose={onClose} title={again ? 'Connect again' : 'Connect iPhone'}>
      {again && (
        <Segmented
          label="Which iPhone"
          value={which}
          onChange={setWhich}
          options={[
            { value: 'same', label: 'Same iPhone' },
            { value: 'new', label: 'New iPhone' },
          ]}
        />
      )}

      {which === 'same' ? (
        <>
          <Step n={1} title="Copy your keys">
            <Keys made={made} />
          </Step>
          <Step n={2} title="Paste them in">
            <PasteKeysPic edit />
            <p className="text-[15px]">Shortcuts → hold “Send to Centient” → Edit</p>
          </Step>
        </>
      ) : (
        <>
          <Step n={1} title="Where do payments go?">
            <div className="-mx-4">
              <Group>
                <AppPickers />
              </Group>
            </div>
          </Step>
          <Step n={2} title="Add the shortcut">
            <AddShortcutPic />
            {made?.shortcutLink ? (
              <a
                href={made.shortcutLink}
                target="_blank"
                rel="noreferrer"
                className={`${BUTTON} text-center`}
              >
                Add to iPhone
              </a>
            ) : (
              <p className="text-[15px] text-muted">The shortcut link isn't set up yet.</p>
            )}
          </Step>
          <Step n={3} title="Paste these when asked">
            <PasteKeysPic />
            <Keys made={made} />
          </Step>
          <Step n={4} title="Make the automation">
            <AutomationPic apps={used.length ? used : BANNER_APPS.map(a => a.label)} />
            <p className="text-[15px]">Shortcuts → Automation → + → Notification</p>
          </Step>
        </>
      )}
      <div className="px-4 pb-4">
        <button type="button" className={`${BUTTON} w-full`} onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  );
}
