// Parts that are downloaded on their own, not with Home (its first paint has a size budget). They are fetched while
// the phone is idle (`loadAhead`, from App), so a tap finds them ready; one tapped before that shows when it lands.
// Not React.lazy: once Suspense has shown its blank, React keeps it up for 300 ms even when the part is already
// there, so every first tap on a tab or a sheet waited a third of a second.
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { showToast } from './Toast';

const parts: (() => Promise<unknown>)[] = [];
let started = false;
const quiet = (get: () => Promise<unknown>) => void get().catch(() => {}); // OnDemand says so when it is opened

/** Fetches every part that isn't here yet; ones named later (inside another part) follow by themselves. */
export function loadAhead() {
  started = true;
  parts.splice(0).forEach(quiet);
}

export function onDemand<P extends object>(
  load: () => Promise<ComponentType<P>>,
  /** `ahead: false`: only when it shows. `waiting`: what holds its place until then. */
  { ahead = true, waiting = null }: { ahead?: boolean; waiting?: ReactNode } = {},
) {
  let part: ComponentType<P> | undefined;
  // The first one to land stays: opened early, a part is asked for twice (its own opening, then `loadAhead`), and a
  // second component in its place would start it over, with everything typed in it gone.
  const get = () => load().then(p => (part ??= p));
  if (ahead && started) quiet(get);
  else if (ahead) parts.push(get);
  return function OnDemand(props: P) {
    const [, landed] = useState(false);
    const { open } = props as { open?: boolean }; // a sheet that failed to load says so each time it is opened
    const Part = part;
    useEffect(() => {
      // What this render had, not `part`: it may have landed since, and then nothing else would draw it.
      if (!Part && open !== false)
        get().then(
          () => landed(true),
          // The browser remembers a file that failed: a second tap can't fetch it, and in Safari a reload can't
          // either.
          () => showToast('Could not load this. Close the app and open it again.', { ms: 5000 }),
        );
    }, [open]);
    return Part ? <Part {...props} /> : waiting;
  };
}

/** A sheet on demand: nothing until it first opens, then it stays mounted, so closing it plays the sheet's own exit. */
export function lazySheet<P extends { open: boolean }>(load: () => Promise<ComponentType<P>>) {
  const Loaded = onDemand(load);
  return function LazySheet(props: P) {
    const opened = useRef(false);
    opened.current ||= props.open;
    return opened.current ? <Loaded {...props} /> : null;
  };
}
