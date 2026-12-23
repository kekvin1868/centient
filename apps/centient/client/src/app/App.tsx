// App shell: the lock screen while the app lock is up, else first run, then five screens behind a tab bar,
// inside Konsta's iOS theme. A tab change slides the new screen in from the side its tab is on.
import { useIsRestoring } from '@tanstack/react-query';
import { App as KonstaApp } from 'konsta/react';
import { useEffect, useRef, useState } from 'react';
import { useAutoLock } from '../features/lock/useAutoLock';
import { BottomNav, TABS, type Screen } from '../layouts/BottomNav';
import { loadAhead, onDemand } from '../ui/onDemand';
import { endToast, Toast } from '../ui/Toast';
import { signedOut } from '../lib/api';
import { locked } from '../lib/lockState';
import { attempt } from '../lib/run';
import { Home } from '../screens/Home';
import { me } from '../lib/state';
import { accountQueries } from '../models/account';
import { budgetQueries } from '../models/budget';
import { queryClient } from '../models/query';
import { waitingLib } from '../models/useWaiting';
import { loadBasics, seedBasics, useBasicsLive } from '../models/workspace';

// Only Home is in the first download. The other tabs, and every sheet, load while the phone is idle after the first
// paint (or at once when tapped first).
const Money = onDemand(() => import('../screens/Money').then(m => m.Money));
const Bills = onDemand(() => import('../screens/Bills').then(m => m.Bills));
const Projects = onDemand(() => import('../screens/Projects').then(m => m.Projects));
const Menu = onDemand(() => import('../screens/Menu').then(m => m.Menu));
// Fetched only when they show: most opens need neither.
const FirstRun = onDemand(() => import('../screens/FirstRun').then(m => m.FirstRun), {
  ahead: false,
});
const LockScreen = onDemand(() => import('../features/lock/LockScreen').then(m => m.LockScreen), {
  ahead: false,
});
const whenIdle = (fn: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(fn) : setTimeout(fn, 1500);

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [ready, setReady] = useState(false);
  const prev = useRef<Screen>('home');
  const [from, setFrom] = useState<'left' | 'right' | null>(null);

  // Wait for the device's saved cache; when it holds the basics, render from it at once and refresh behind it.
  const restoring = useIsRestoring();
  // While locked nothing loads and nothing of the app is on screen; unlocking starts it as a fresh open would.
  const isLocked = locked.value;
  useAutoLock();
  useBasicsLive(!restoring && !isLocked);
  useEffect(() => {
    if (restoring || isLocked) return;
    if (seedBasics()) setReady(true);
    // With nothing saved yet, the first paint also waits for Home's top (asked for at the same time, index.html), so
    // the log box isn't pushed down a moment later. No retries: if one fails, Home shows and asks again itself.
    Promise.all([
      attempt(loadBasics),
      queryClient.prefetchQuery({ ...accountQueries.balances(), retry: false }),
      queryClient.prefetchQuery({ ...budgetQueries.status(), retry: false }),
    ]).then(() => {
      setReady(true);
      if (me.value?.workspace.onboarded_at)
        whenIdle(() => void import('./fetchAhead').then(m => m.fetchAhead()).catch(() => {}));
    });
    whenIdle(() => {
      loadAhead();
      waitingLib().catch(() => {});
    });
  }, [restoring, isLocked]);
  useEffect(() => {
    if (prev.current !== screen) {
      endToast(); // a delete waiting on Undo is sent now, so this screen's balances include it
      scrollTo(0, 0);
    }
    prev.current = screen;
  }, [screen]);

  const go = (next: Screen) => {
    if (next !== screen) {
      const seat = (s: Screen) => TABS.findIndex(t => t.screen === s);
      setFrom(seat(next) > seat(screen) ? 'right' : 'left');
    }
    setScreen(next);
  };

  return (
    <KonstaApp theme="ios" safeAreas>
      {isLocked ? (
        <LockScreen />
      ) : !ready || !me.value ? null : !me.value.workspace.onboarded_at ? (
        <FirstRun onDone={() => setScreen('home')} />
      ) : (
        <>
          <div key={screen} className={from ? `fx-in-${from}` : ''}>
            {screen === 'home' && (
              <Home
                onGoMoney={() => go('money')}
                onGoBills={() => go('bills')}
                onGoProjects={() => go('projects')}
              />
            )}
            {screen === 'money' && <Money onShowAccount={() => go('home')} />}
            {screen === 'bills' && <Bills />}
            {screen === 'projects' && <Projects />}
            {screen === 'menu' && <Menu />}
          </div>
          <BottomNav current={screen} onGo={go} />
        </>
      )}
      {/* The sign-in ran out while the app was open (lib/api). A Home Screen app has no reload button, so this
          is it: the reload meets Cloudflare Access's sign-in page. Above dialogs (9000), below the toast. */}
      {signedOut.value && (
        <button
          type="button"
          className="fixed inset-x-0 top-0 z-[9400] bg-pink px-4 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] text-[15px] text-white"
          onClick={() => location.reload()}
        >
          Signed out. Tap to sign in again.
        </button>
      )}
      <Toast />
    </KonstaApp>
  );
}
