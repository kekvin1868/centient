// What the empty log box shows, typed like a terminal. Left alone, the question and an example take turns, each erased
// letter by letter before the next is typed. A tap clears the box at once: words left in a field read as something you
// typed. The block cursor then waits where your first letter goes (the example moves under the box, LogBox). Left
// empty, the question is typed back. With reduced motion: the question, no turns, no blinking.
import { useEffect, useState, type ReactNode } from 'react';
import { reducedMotion } from '../../lib/motion';

const LINES = ['What did you spend?', 'Try: kopi 25rb gopay'];
const QUESTION = 0;
const EXAMPLE = 1;
/** Milliseconds a letter, and how long a finished line stays: the numbers to tune. */
const ERASE = 22;
const TYPE = 42;
const REST = 4500;
/** A tap clears two letters a frame: gone in about 0.15s. */
const CLEAR = 15;

/** The words in the box with a terminal's block cursor after them, laid over the input (which draws the typed words). */
export function LogCursor({ children, turn }: { children?: ReactNode; turn: string | number }) {
  return (
    <span
      className="log-ask pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre text-muted"
      aria-hidden="true"
    >
      {children}
      {/* A new key restarts the blink: the cursor is solid while letters come and go. */}
      <span key={turn} className="block-cursor" />
    </span>
  );
}

export function LogPlaceholder({ focused }: { focused: boolean }) {
  const [shown, setShown] = useState({
    line: QUESTION,
    letters: focused ? 0 : LINES[QUESTION].length,
  });
  useEffect(() => {
    if (reducedMotion()) {
      setShown({ line: QUESTION, letters: focused ? 0 : LINES[QUESTION].length });
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    let { line, letters } = shown;
    let next = QUESTION;
    let typing = false;
    const clear = () => {
      letters = Math.max(0, letters - 2);
      setShown({ line, letters });
      if (letters) timer = setTimeout(clear, CLEAR);
    };
    const turn = () => {
      if (!typing && letters === 0) {
        typing = true;
        line = next;
      }
      letters += typing ? 1 : -1;
      setShown({ line, letters });
      if (!typing || letters < LINES[line].length) {
        timer = setTimeout(turn, typing ? TYPE : ERASE);
      } else {
        next = line === QUESTION ? EXAMPLE : QUESTION;
        typing = false;
        timer = setTimeout(turn, REST);
      }
    };
    if (focused) clear();
    else if (line === QUESTION && letters === LINES[line].length) {
      next = EXAMPLE; // just opened: the question is already there
      timer = setTimeout(turn, REST);
    } else turn();
    return () => clearTimeout(timer);
    // `shown` is only where a turn starts from; following it would restart the turn at every letter.
  }, [focused]);
  return <LogCursor turn={shown.letters}>{LINES[shown.line].slice(0, shown.letters)}</LogCursor>;
}
