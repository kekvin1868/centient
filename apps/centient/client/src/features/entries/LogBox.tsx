// The log box: what you type turns into cards (chips). No Add button: Enter / Done logs every ready card,
// flick one card up to log just it; cards with a question wait for an answer. Entries go through the outbox
// (models/outbox), so logging works with no signal: the row shows at once and is sent when it can be.
import { useLimitGate } from './limitGate';
import { parseQuickAdd, resolveSums } from '@centient/quickadd';
import { ArrowCounterClockwise, KeyReturn, PencilSimple, Question } from '../../ui/icons';
import {
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { buzz } from '../../lib/motion';
import { attempt } from '../../lib/run';
import {
  active,
  catalog,
  lastPockets,
  me,
  qctx,
  selectedAccount,
  setStartPocket,
  startPocket,
} from '../../lib/state';
import { showToast } from '../../ui/Toast';
import { blankForm, chipView, fromDraft, toCommand, type LogItem } from './form';
import { LogChip } from './LogChip';
import { LogCursor, LogPlaceholder } from './LogPlaceholder';
import { PocketPicker } from './PocketPicker';
import { entryApi } from '../../models/entry';
import { lazySheet } from '../../ui/onDemand';

/** The full form for one card, as the screen composes it (screens/LogForm). */
export type LogFormProps = {
  open: boolean;
  item: LogItem | null;
  onClose: () => void;
  onSave: (i: LogItem) => unknown;
  /** The money was logged as a project's payout instead: the card is done. */
  onPaid: (i: LogItem) => void;
};

// Downloaded after Home's first paint, like the form itself.
const LogGuideSheet = lazySheet(() => import('./LogGuideSheet').then(m => m.LogGuideSheet));

export function LogBox({ Form }: { Form: ComponentType<LogFormProps> }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [edits, setEdits] = useState<Record<string, LogItem>>({});
  const [pending, setPending] = useState<LogItem[]>([]);
  const [sheet, setSheet] = useState<LogItem | null>(null);
  const [saving, setSaving] = useState(false);
  const { gate, sheet: overLimit } = useLimitGate();
  const [guide, setGuide] = useState(false);
  // The last sum "=" worked out: `to` is the line it left, `from` the line as typed. Good until the line changes.
  const [sum, setSum] = useState<{ from: string; to: string } | null>(null);
  const undoable = sum?.to === text ? sum : null;
  const input = useRef<HTMLInputElement>(null);
  // The block cursor follows what you type while the caret is at the end of a line that fits. Anywhere else (moved
  // into the words, a selection, a long line that scrolls) the phone's own caret shows: ours can't know where it is.
  const [atEnd, setAtEnd] = useState(true);
  const track = () => {
    const el = input.current;
    if (el?.value)
      setAtEnd(el.selectionStart === el.value.length && el.scrollWidth <= el.clientWidth);
  };
  useLayoutEffect(track); // every time: sums and Undo rewrite the line, and a wider key (×2) narrows the box
  const today = me.value?.today ?? '';
  // Typing stays instant: the cards are worked out from a copy React may let lag a key or two behind.
  const typed = useDeferredValue(text);

  const cardsFor = (line: string) => {
    if (!line.trim() || !qctx.value) return [];
    // The account Home shows is where a line goes unless it names one; else the last one used. Rupiah accounts only:
    // a typed "25rb" is rupiah, and on a crypto account it would be read as that coin's smallest units.
    // (A person's tab can be on Home for its Activity; a line is never spent from one.)
    const shown = catalog.value.accounts.find(a => a.id === selectedAccount.value);
    const home = shown?.kind === 'IOU' ? undefined : shown;
    const ctx = {
      ...qctx.value,
      lastAccountId: home?.currency_code === 'IDR' ? home.id : qctx.value.lastAccountId,
    };
    return parseQuickAdd(line, ctx).map((d, i) => {
      const key = `${i}:${d.text}`;
      const item = edits[key] ?? fromDraft(d, key, null);
      // Each line starts on the pocket its own account last logged to (the one picked under the box).
      return !edits[key] && d.type !== 'TRANSFER'
        ? { ...item, form: { ...item.form, envelopeId: startPocket(item.form.accountId) } }
        : item;
    });
  };
  const live = useMemo(
    () => cardsFor(typed),
    [typed, edits, qctx.value, selectedAccount.value, lastPockets.value, catalog.value],
  );
  const items = [...live, ...pending];
  // Whose pockets show: the accounts the lines go to, so a line naming another account (or any line on All accounts)
  // brings its own; with nothing typed, the account Home is on.
  const going = items.filter(i => i.form.type !== 'TRANSFER').map(i => i.form.accountId);
  const pickers = [...new Set(items.length ? going : [selectedAccount.value])].flatMap(id => {
    const account = catalog.value.accounts.find(a => a.id === id);
    const pockets = active(catalog.value.envelopes).filter(e => e.account_id === id);
    return account && pockets.length > 1 ? [{ account, pockets }] : [];
  });
  const ready = items.filter(i => chipView(i).state === 'ready');

  const undoSum = () => {
    if (!undoable) return;
    setText(undoable.from);
    input.current?.focus();
  };
  const typeLine = (v: string) => {
    // Backspace right after a sum brings the sum back instead of eating the result.
    if (undoable && v.length === text.length - 1) return setText(undoable.from);
    const line = v.includes('=') ? resolveSums(v) : v;
    if (line !== v) setSum({ from: v.replace(/=/g, '').trimEnd(), to: line });
    setText(line);
  };

  const update = (item: LogItem) => {
    if (pending.some(p => p.key === item.key))
      setPending(pending.map(p => (p.key === item.key ? item : p)));
    else setEdits({ ...edits, [item.key]: item });
  };
  const remove = (item: LogItem) => {
    if (pending.some(p => p.key === item.key)) setPending(pending.filter(p => p.key !== item.key));
    else
      setText(
        live
          .filter(i => i.key !== item.key)
          .map(i => i.text)
          .join(', '),
      );
  };

  /** The account stays on the pocket last logged to. */
  const remember = ({ form }: LogItem) => {
    if (form.type !== 'TRANSFER' && form.accountId) setStartPocket(form.accountId, form.envelopeId);
  };
  /** A pocket tapped under the box: for the next line, and for this account's cards already edited or waiting. */
  const pickPocket = (accountId: string, envelopeId: string | null) => {
    const move = (i: LogItem) =>
      i.form.accountId === accountId && i.form.type !== 'TRANSFER'
        ? { ...i, form: { ...i.form, envelopeId } }
        : i;
    setStartPocket(accountId, envelopeId);
    setEdits(Object.fromEntries(Object.entries(edits).map(([k, i]) => [k, move(i)])));
    setPending(pending.map(move));
  };

  /** A card as what is saved: its entry (with what quick add learns from it) and any entry that covers a gap. */
  const saves = (i: LogItem) => {
    const r = toCommand(i.form);
    if ('error' in r) throw new Error(r.error);
    const learn = i.rawMerchant
      ? { rawMerchant: i.rawMerchant, suggestedMerchant: i.suggestedMerchant }
      : undefined;
    return [{ command: r.command, learn }, ...(r.extra ?? []).map(command => ({ command }))];
  };

  const submit = async () => {
    // Enter can beat the deferred cards: always log what is in the box now.
    const items = [...(typed === text ? live : cardsFor(text)), ...pending];
    const ready = items.filter(i => chipView(i).state === 'ready');
    if (!ready.length) {
      if (items.length) showToast('Answer the question on the card first');
      return;
    }
    // Over a card's limit: OVER THE LIMIT first; Go back leaves the box as it is.
    void gate(
      ready.map(i => i.form),
      forms =>
        void logReady(
          items,
          ready.map((i, n) => ({ ...i, form: forms[n] })),
        ),
    );
  };
  const logReady = async (items: LogItem[], ready: LogItem[]) => {
    setSaving(true);
    const ok = await attempt(() => entryApi.logAll(ready.flatMap(saves)));
    setSaving(false);
    if (!ok) return;
    ready.forEach(remember);
    buzz(20);
    // Cards still waiting for an answer stay, detached from the cleared box.
    setPending(
      items
        .filter(i => chipView(i).state !== 'ready')
        .map((i, n) => ({ ...i, key: `p${Date.now()}-${n}` })),
    );
    setText('');
    setEdits({});
    showToast(ready.length === 1 ? 'Logged' : `Logged ${ready.length} entries`);
  };

  /** A flicked card: logs it, or springs back while OVER THE LIMIT asks (it logs from there). */
  const logOne = (item: LogItem) =>
    new Promise<boolean>(done => {
      void gate([item.form], ([form]) => void logChecked({ ...item, form }).then(done)).then(
        asked => asked && done(false),
      );
    });
  /** Logs one card (flicked up, or saved from its sheet). */
  const logChecked = async (item: LogItem) => {
    if (!(await attempt(() => entryApi.logAll(saves(item))))) return false;
    remember(item);
    buzz(20);
    setSheet(null);
    remove(item);
    showToast('Logged');
    return true;
  };
  const manual = () => {
    const accountId = selectedAccount.value ?? qctx.value?.lastAccountId ?? null;
    setSheet({
      key: `m${Date.now()}`,
      text: '',
      form: {
        ...blankForm(today),
        accountId,
        envelopeId: startPocket(accountId),
      },
      candidates: [],
      askAmount: false,
      askCharged: false,
      rawMerchant: '',
      suggestedMerchant: '',
    });
  };

  // The key on the right says what Enter will do: log (cyan, with a count), or, with nothing typed, open the full
  // form. While a card still asks something it is `?`: the logging guide (Enter still says to answer the card).
  const key = ready.length ? (
    <button
      type="submit"
      className="keycap gap-1 [animation:nudge_1.4s_ease-in-out_infinite]"
      disabled={saving}
      aria-label={`Log ${ready.length} entr${ready.length === 1 ? 'y' : 'ies'}`}
    >
      <span className="flex items-center gap-1">
        <KeyReturn size={18} weight="bold" aria-hidden="true" />
        {ready.length > 1 && `×${ready.length}`}
      </span>
    </button>
  ) : items.length ? (
    <button
      type="button"
      className="keycap keycap-quiet"
      onClick={() => setGuide(true)}
      aria-label="How to log"
    >
      <Question size={18} weight="bold" aria-hidden="true" />
    </button>
  ) : (
    <button
      type="button"
      className="keycap keycap-quiet"
      onClick={manual}
      aria-label="Add without typing"
    >
      <PencilSimple size={18} weight="bold" aria-hidden="true" />
    </button>
  );

  return (
    <section>
      {overLimit}
      <form
        className={`panel mx-4 flex items-center gap-2 rounded-[18px] bg-white py-1.5 pl-4 pr-1.5 dark:bg-raised ${focused ? 'outline-2 -outline-offset-1 outline-primary' : ''}`}
        onSubmit={e => {
          e.preventDefault();
          submit();
        }}
      >
        <span className="text-[16px] text-primary" aria-hidden="true">
          ▶
        </span>
        <span className="relative min-w-0 flex-1 text-[17px] font-medium">
          {!text ? (
            <LogPlaceholder focused={focused} />
          ) : (
            focused &&
            atEnd && (
              <LogCursor turn={text}>
                <span className="invisible">{text}</span>
              </LogCursor>
            )
          )}
          <input
            // The room on the right is the block cursor's: a line that reaches into it hands over to the phone's caret.
            className={`relative block w-full bg-transparent py-2 pr-3.5 outline-none ${!text || atEnd ? 'caret-transparent' : ''}`}
            value={text}
            aria-label="What did you spend or receive?"
            aria-describedby="log-hint"
            autoComplete="off"
            enterKeyHint="done"
            ref={input}
            onSelect={track}
            onFocus={() => {
              clearTimeout(leaving.current);
              setFocused(true);
            }}
            // A moment later: the example under the box goes away then, and a button tapped below it must not move
            // from under the finger.
            onBlur={() => (leaving.current = setTimeout(() => setFocused(false), 200))}
            onKeyDown={e => {
              // Cmd+Z / Ctrl+Z. The browser's own undo can't see a line we rewrote, so this one is ours.
              if (
                undoable &&
                (e.metaKey || e.ctrlKey) &&
                !e.shiftKey &&
                e.key.toLowerCase() === 'z'
              ) {
                e.preventDefault();
                undoSum();
              }
            }}
            // A sum closed with "=" turns into its result as it is typed (19k/3= -> 6.333).
            onChange={e => typeLine((e.target as HTMLInputElement).value)}
          />
        </span>
        {undoable && (
          <button
            type="button"
            className="keycap keycap-quiet"
            onMouseDown={e => e.preventDefault()} // keeps the phone's keyboard open
            onClick={undoSum}
          >
            <span className="flex items-center gap-1">
              <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
              Undo
            </span>
          </button>
        )}
        {key}
      </form>
      {pickers.map(({ account, pockets }) => (
        <div key={account.id} className="mt-3">
          <p className="mx-5 mb-1.5 text-[14px] text-muted" aria-hidden="true">
            Pocket in {account.name}
          </p>
          <PocketPicker
            label={`Pocket in ${account.name}`}
            pockets={pockets}
            mainId={account.default_envelope_id}
            value={startPocket(account.id)}
            scroll
            onChange={p => pickPocket(account.id, p)}
          />
        </div>
      ))}
      <p
        id="log-hint"
        // Left alone, the box shows the example itself; once tapped it is empty, and the example is here.
        className={
          focused || items.length || undoable ? 'mx-5 mt-2.5 text-[14px] text-muted' : 'sr-only'
        }
      >
        {undoable
          ? `Worked out from ${undoable.from}`
          : ready.length
            ? 'Enter logs every ready card · flick one up to log just it'
            : items.length
              ? 'Answer the card below, then press Enter'
              : 'Try: kopi 25rb gopay, grab 18k'}
      </p>
      <div className="mx-4 mt-3">
        {items.map((i, n) => (
          <LogChip
            // Live cards keep their place while you type, so a key press updates them instead of remounting
            // each one (and replaying its entrance); `i.key` (with the text) still ties edits to the words.
            key={n < live.length ? `live:${n}` : i.key}
            item={i}
            today={today}
            onChange={update}
            onOpen={() => setSheet(i)}
            onLog={() => logOne(i)}
          />
        ))}
      </div>
      <LogGuideSheet open={guide} onClose={() => setGuide(false)} />
      <Form
        key={sheet?.key ?? 'none'}
        open={Boolean(sheet)}
        item={sheet}
        onClose={() => setSheet(null)}
        onSave={logChecked}
        onPaid={i => {
          setSheet(null);
          remove(i);
        }}
      />
    </section>
  );
}
