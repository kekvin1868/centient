// The apps payments are caught from, the person's own list (Settings → Auto-log payments, and Connect iPhone): each with
// the account its payments go to. Add one with a tap or by typing its name; swipe one left (or tap it) to remove it.
import { Plus, Trash } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { everyday } from '../../lib/state';
import {
  accountFor,
  appName,
  inboxApi,
  inboxQueries,
  SUGGESTED_APPS,
  type AutoLogApp,
} from '../../models/inbox';
import { persist } from '../../models/query';
import { workspaceQueries } from '../../models/workspace';
import { keyStyle } from '../../ui/Key';
import { SwipeRow } from '../../ui/SwipeRow';
import { showToast } from '../../ui/Toast';

// The log box knows these apps too ("kopi 25rb gopay" goes to GoPay's account).
const CHANGED = [inboxQueries.all(), workspaceQueries.quickadd().queryKey];
const save = (a: AutoLogApp) => persist(() => inboxApi.saveApp(a), CHANGED);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** An app's badge: its first letter on a pixel tile, one colour per place in the list. */
export function AppTile({ name, at }: { name: string; at: number }) {
  return (
    <span aria-hidden="true" className="app-tile" data-tone={at % 4}>
      {name[0]?.toUpperCase()}
    </span>
  );
}

/** Rows for a `Group`: one per app, then Add. `onAdded` hears the name of an app that joined the list. */
export function AppList({ onAdded }: { onAdded?: (name: string) => void }) {
  const { data: apps } = useQuery(inboxQueries.apps());
  const [swiped, setSwiped] = useState<string | null>(null);
  const accounts = everyday();
  const remove = async (a: AutoLogApp) => {
    setSwiped(null);
    if (await persist(() => inboxApi.removeApp(a.app), CHANGED))
      showToast(`${appName(a.app)} removed`, {
        action: { label: 'Undo', run: () => void save(a) },
      });
  };
  if (!apps) return null;
  return (
    <>
      {apps.map((a, i) => {
        const name = appName(a.app);
        return (
          <SwipeRow
            key={a.app}
            media={<AppTile name={name} at={i} />}
            title={name}
            trail={
              <span className="relative flex min-h-11 max-w-[50%] shrink-0 items-center gap-1 pr-2">
                <span className={`truncate ${a.accountId ? 'text-muted' : 'text-primary'}`}>
                  {accounts.find(x => x.id === a.accountId)?.name ?? 'Pick account'}
                </span>
                <span aria-hidden="true" className="text-xs text-muted">
                  ▾
                </span>
                <select
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                  aria-label={`Account for ${name}`}
                  value={a.accountId ?? ''}
                  onChange={async e => {
                    if (await save({ app: a.app, accountId: e.target.value || null }))
                      showToast('Saved');
                  }}
                >
                  <option value="">Ask me each time</option>
                  {accounts.map(x => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </span>
            }
            open={swiped === a.app}
            onSwipe={o => setSwiped(o ? a.app : null)}
            action={{ label: `Remove ${name}`, icon: Trash, danger: true, run: () => remove(a) }}
          />
        );
      })}
      <li>
        <AddApp apps={apps} onAdded={onAdded} />
      </li>
    </>
  );
}

/** "Add an app": unfolds the known names as one-tap keys, and a field for any other. Open while the list is empty. */
function AddApp({ apps, onAdded }: { apps: AutoLogApp[]; onAdded?: (name: string) => void }) {
  const [asked, setAsked] = useState(false);
  const [typed, setTyped] = useState('');
  const has = (name: string) => apps.some(a => same(appName(a.app), name.trim()));
  const add = async (raw: string) => {
    const name = raw.trim();
    if (!name) return;
    if (has(name)) return showToast(`${name} is already in your list`);
    const account = accountFor(name, everyday());
    if (!(await save({ app: name, accountId: account?.id ?? null }))) return;
    setTyped('');
    setAsked(false);
    showToast(account ? `${name} added, into ${account.name}` : `${name} added. Pick its account`);
    onAdded?.(name);
  };
  const open = asked || !apps.length;
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      {apps.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setAsked(!asked)}
          className="-my-3 flex min-h-12 items-center gap-2 text-left text-primary active:opacity-70"
        >
          <Plus size={18} weight="bold" aria-hidden="true" /> Add an app
        </button>
      )}
      {open && (
        <form
          className="flex flex-col gap-3 pb-1"
          onSubmit={e => {
            e.preventDefault();
            void add(typed);
          }}
        >
          <div className="flex flex-wrap gap-2" role="group" aria-label="Apps to add">
            {SUGGESTED_APPS.filter(n => !has(n)).map(n => (
              <button
                key={n}
                type="button"
                className={`min-h-11 min-w-11 ${keyStyle({ size: 'small' })}`}
                onClick={() => add(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              className="min-h-11 min-w-0 flex-1 rounded-sm border-2 border-edge bg-transparent px-3 text-[16px] outline-none placeholder:text-muted focus:border-ink"
              aria-label="Another app"
              placeholder="Another app"
              maxLength={30}
              autoCapitalize="words"
              autoCorrect="off"
              value={typed}
              onChange={e => setTyped(e.target.value)}
            />
            <button
              type="submit"
              disabled={!typed.trim()}
              className={`min-w-11 ${keyStyle({ main: true, size: 'small' })}`}
            >
              Add
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
