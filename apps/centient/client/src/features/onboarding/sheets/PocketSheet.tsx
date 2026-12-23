// One pocket's balance on Cash App's keypad, plus its name and kind when it isn't Main. Main is shown as the account's
// BALANCE (never named). Raising an amount asks where the extra comes from, live on the pour bar: From balance or From
// pocket (this account's, the total stays), New money (the total grows) or another account (its balance or a pocket).
// Only places that hold money are offered. Lowering a pocket gives the difference back to the balance. LEAVE ??? keeps
// it unknown.
import { useLayoutEffect, useRef, useState } from 'react';
import { formatMoney, POCKET_KINDS } from '../../../lib/format';
import { Keypad, keypadKey, keypadValue, pressKey } from '../../../ui/night/Keypad';
import { NightSheet } from '../../../ui/night/NightSheet';
import { typing } from '../../../ui/night/useLayers';
import {
  accountBalance,
  editPocket,
  modesFor,
  NAME_MAX,
  pocketSources,
  setAmount,
  sources,
  type AccountDraft,
  type Draft,
  type Mode,
  type PocketDraft,
  type PocketKind,
  type Source,
} from '../model/draft';
import { isCard } from '../../../../../src/domain/recurring';
import { PourBar, type Part } from './PourBar';

type Props = {
  draft: Draft;
  account: AccountDraft;
  pocket: PocketDraft;
  /** The whole draft after this change (undo = the one before); `note` toasts with UNDO (money from another account). */
  onSave: (next: Draft, note?: string) => void;
  onDelete: () => void;
  onClose: () => void;
};

const MODES: Record<Mode, string> = {
  BALANCE: 'FROM BALANCE',
  POCKET: 'FROM POCKET',
  BUDGET: 'NEW MONEY',
  ACCOUNT: 'OTHER ACCOUNT',
};

export function PocketSheet({ draft, account, pocket, onSave, onDelete, onClose }: Props) {
  const [digits, setDigits] = useState(pocket.balance === null ? '' : String(pocket.balance));
  const [name, setName] = useState(pocket.name);
  const [kind, setKind] = useState<PocketKind>(pocket.kind);
  const modes = modesFor(draft, account, pocket);
  const [mode, setMode] = useState<Mode>(modes[0]);
  const rows = mode === 'POCKET' ? pocketSources(account, pocket.key) : sources(draft, account.key);
  const [picked, setPicked] = useState<string | null>(null);
  const from = rows.find(r => r.pocket === picked) ?? rows.find(r => r.balance) ?? null;
  const [refused, setRefused] = useState(0);
  const at = account.pockets.indexOf(pocket);
  const owe = isCard(account.kind);
  const body = useRef<HTMLDivElement>(null);

  const press = (k: string) => {
    const next = pressKey(digits, k);
    if (next === null) setRefused(r => r + 1);
    else setDigits(next);
  };
  const v = keypadValue(digits);
  const old = pocket.balance ?? 0;
  const raising = !owe && v !== null && Boolean(digits) && v > old;
  // While not raising, the switch is hidden and nothing is taken from anywhere.
  const source: Source = !raising
    ? { kind: 'BUDGET' }
    : mode !== 'ACCOUNT' && mode !== 'POCKET'
      ? { kind: mode }
      : from
        ? { kind: 'ACCOUNT', account: from.account, pocket: from.pocket }
        : { kind: 'BUDGET' };
  const named = pocket.main ? draft : editPocket(draft, account.key, pocket.key, { name, kind });
  const result = (amount: number | null) =>
    setAmount(named, account.key, pocket.key, amount, source);
  const preview = v !== null && digits ? result(v) : null;
  const short = preview && 'short' in preview ? preview.short : null;

  const listed = raising && (mode === 'POCKET' || mode === 'ACCOUNT');
  /** What a row holds after this: only the picked one changes. */
  const left = (key: string) =>
    preview && 'draft' in preview
      ? preview.draft.flatMap(a => a.pockets).find(p => p.key === key)?.balance
      : null;
  // On a short phone the name scrolls away, never where the money comes from.
  useLayoutEffect(() => {
    if (raising && body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [raising, mode]);

  const save = (amount: number | null, close: () => void) => {
    const r = result(amount);
    if ('short' in r) {
      setRefused(n => n + 1);
      return;
    }
    const took = source.kind === 'ACCOUNT' && from && amount !== null ? amount - old : 0;
    const giver = mode === 'POCKET' ? from : draft.find(a => a.key === from?.account);
    onSave(r.draft, took > 0 ? `MOVED ${formatMoney(took)} FROM ${giver?.name}` : undefined);
    close();
  };
  /** SET: what was typed, or a shake when it is a sum that can't be worked out or the source is short. */
  const set = (close: () => void) => {
    if (v === null) setRefused(r => r + 1);
    else save(digits ? v : 0, close);
  };

  const question = owe ? (
    <>
      How much is already used on <em>{account.name}</em>?
    </>
  ) : (
    <>
      What's in <em>{account.name}</em>?
    </>
  );
  const bar = raising && preview && 'draft' in preview ? pour(preview.draft) : null;

  /** The pour bar for the preview: what stays, what pours in, what is new. */
  function pour(next: Draft) {
    const delta = v! - old;
    const label = pocket.main ? 'Balance' : name || pocket.name;
    if (mode === 'ACCOUNT' && from) {
      const src = draft.find(a => a.key === from.account);
      return (
        <PourBar
          title={from.main ? `${src?.name} · BALANCE` : `${src?.name} · ${from.name}`}
          total={formatMoney(from.balance ?? 0)}
          parts={[
            { label: 'Stays', amount: left(from.pocket) ?? 0, tone: 'base' },
            { label, amount: delta, tone: 'slice' },
          ]}
          legend={false}
        />
      );
    }
    if (pocket.main && mode !== 'POCKET') return null; // Set amount: just the number
    const a = next.find(x => x.key === account.key)!;
    const giver = mode === 'POCKET' ? from?.pocket : a.pockets.find(p => p.main)!.key;
    const parts: Part[] = a.pockets
      .filter(p => p.key !== pocket.key)
      .map(p => ({
        label: p.main ? 'Balance' : p.name,
        amount: p.balance ?? 0,
        tone: p.key === giver ? 'base' : 'other',
      }));
    if (mode === 'BUDGET')
      parts.push(
        { label, amount: old, tone: 'slice' },
        { label: 'New', amount: delta, tone: 'new' },
      );
    else parts.push({ label, amount: v!, tone: 'slice' });
    const before = accountBalance(account) ?? 0;
    const after = accountBalance(a) ?? 0;
    return (
      <PourBar
        title={account.name}
        total={`${formatMoney(after)}${after === before ? ' · SAME' : ' ↑'}`}
        parts={parts}
        legend={!listed}
      />
    );
  }

  return (
    <NightSheet
      label={pocket.main ? `Balance in ${account.name}` : `${pocket.name} in ${account.name}`}
      title={
        pocket.main
          ? `${account.name} · BALANCE`
          : `${account.name} · POCKET ${at}/${account.pockets.length - 1}`
      }
      meta={
        pocket.main
          ? ''
          : close => (
              <button
                type="button"
                className="n-del"
                onClick={async () => {
                  await close();
                  onDelete();
                }}
              >
                DELETE
              </button>
            )
      }
      onClose={onClose}
      onKey={(e, close) => {
        if (typing(e)) {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLElement).blur();
          }
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          set(close);
          return;
        }
        if (e.key === '?') {
          save(null, close);
          return;
        }
        const k = keypadKey(e);
        if (k) {
          e.preventDefault();
          press(k);
        }
      }}
    >
      {close => (
        <>
          <div className="k-body" ref={body}>
            {pocket.main ? (
              <p className="k-q">{question}</p>
            ) : (
              <>
                <div className="k-name">
                  <input
                    value={name}
                    maxLength={NAME_MAX}
                    aria-label="Pocket name"
                    autoComplete="off"
                    onChange={e => setName(e.target.value)}
                  />
                </div>
                <div className="k-kinds">
                  {(['SPENDING', 'SAVINGS'] as const).map(k => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={kind === k}
                      onClick={() => setKind(k)}
                    >
                      {POCKET_KINDS[k].toUpperCase()}
                    </button>
                  ))}
                </div>
              </>
            )}
            <Keypad
              digits={digits}
              onPress={press}
              empty="???"
              refused={refused}
              between={
                <>
                  {raising && modes.length > 1 && (
                    <div
                      className="k-modes"
                      role="radiogroup"
                      aria-label="Where the money comes from"
                    >
                      {modes.map(m => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={mode === m}
                          onClick={() => setMode(m)}
                        >
                          {pocket.main && m === 'BUDGET' ? 'SET AMOUNT' : MODES[m]}
                        </button>
                      ))}
                    </div>
                  )}
                  {listed && (
                    <div className="n-pockets k-tree" role="radiogroup" aria-label="Take from">
                      {rows.map(r => (
                        <button
                          key={r.pocket}
                          type="button"
                          role="radio"
                          className={`n-pk ${r.main || mode === 'POCKET' ? '' : 'sub'}`}
                          aria-checked={from?.pocket === r.pocket}
                          disabled={!r.balance}
                          onClick={() => setPicked(r.pocket)}
                        >
                          <span>
                            {!r.main && mode === 'ACCOUNT' && <i aria-hidden="true">└ </i>}
                            {r.name}
                          </span>
                          <small>{r.main ? 'BALANCE' : ''}</small>
                          <span className="money">
                            {r.balance === null ? (
                              <span className="unk">???</span>
                            ) : (
                              formatMoney(r.balance)
                            )}
                            {from?.pocket === r.pocket &&
                              preview &&
                              !short &&
                              ` → ${formatMoney(left(r.pocket) ?? 0)}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {bar}
                  {short && (
                    <p className="k-short" role="alert">
                      {short.name} has {formatMoney(short.have)}
                    </p>
                  )}
                  {!raising && !pocket.main && digits && v !== null && v < old && (
                    <p className="n-note k-back">{formatMoney(old - v)} goes back to the balance</p>
                  )}
                </>
              }
            />
          </div>
          <div className="k-acts">
            <button type="button" className="n-btn" onClick={() => save(null, close)}>
              LEAVE ???
            </button>
            <button type="button" className="n-go" onClick={() => set(close)}>
              SET ▸
            </button>
          </div>
        </>
      )}
    </NightSheet>
  );
}
