// Timing for the night theme's TV effects. Waits shrink to almost nothing when the user asks for less motion.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../lib/motion';

export const wait = (ms: number) =>
  new Promise<void>(r => setTimeout(r, reducedMotion() ? Math.min(ms, 30) : ms));

/** Exit animation before unmount: render with `leaving` (a TV switch-off class), await leave(), then go. */
export function useLeave(ms: number) {
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(async () => {
    setLeaving(true);
    await wait(ms);
  }, [ms]);
  return [leaving, leave] as const;
}

/** Dialog transitions, each an enter class and an exit class (fx-in-<name>, fx-out-<name>) in night.css. One
 *  meaning each, never picked at random: rise = a sheet comes up from the bottom edge and drops back; glitch = a
 *  question or warning in the middle of the screen; tv = the first run's full-screen board. */
type Fx = 'rise' | 'glitch' | 'tv';
export const OUT_MS: Record<Fx, number> = { rise: 180, glitch: 270, tv: 340 };

/** An element that enters and leaves with one effect: spread `cls` on it, await leave(). */
export function useFx(fx: Fx) {
  const [leaving, leave] = useLeave(OUT_MS[fx]);
  return { leaving, leave, cls: leaving ? `fx-out-${fx}` : `fx-in-${fx}` };
}

/**
 * A dialog shown by an `open` flag: mounted while open and through its exit after it turns false. `gen` changes on
 * every opening, so key the dialog by it to start fresh. `closed` is the dialog's onClose, called once its exit has
 * played: it tells the parent, unless the parent closed it itself or has opened it again since (then a new one is up,
 * and the old one's end must not close it).
 */
export function usePresence(open: boolean, onClose: () => void) {
  const [mounted, setMounted] = useState(open);
  const [gen, setGen] = useState(0);
  const now = useRef({ open, gen, onClose });
  now.current = { open, gen, onClose };
  const was = useRef(open);
  // Only a real reopening starts fresh; remounting right after the first show would steal a field's focus.
  // Before the browser goes on, so an exit that ends right now already finds the new `gen`.
  useLayoutEffect(() => {
    if (open && !was.current) {
      setMounted(true);
      setGen(g => g + 1);
    }
    was.current = open;
  }, [open]);
  const closed = () => {
    if (now.current.gen !== gen) return;
    setMounted(false);
    if (now.current.open) now.current.onClose();
  };
  return { mounted, gen, closed };
}
