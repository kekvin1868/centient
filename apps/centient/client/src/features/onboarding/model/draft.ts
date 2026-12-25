// The first-run setup as an editable draft: nothing reaches the server until the user confirms. Every action is a
// pure function that returns a new draft, so undo is just the previous value.
import type { Account } from '../../../../../src/repos/accounts';
import type { Envelope } from '../../../../../src/repos/envelopes';
import { isCard } from '../../../../../src/domain/recurring';
import { nextProjectName } from '../../../../../src/domain/rounds';
import type { NewProject } from '../../../models/project';

export type PocketKind = 'SPENDING' | 'SAVINGS';
/** `balance` null = not set yet (shown as ???). `id` is the server's, null until saved. */
export type PocketDraft = {
  key: string;
  id: string | null;
  name: string;
  kind: PocketKind;
  balance: number | null;
  main: boolean;
};
/**
 * A card / pay later's limit and bill days (closing day, pay-by day), and what is used of the limit: `billed` still
 * unpaid on its last bill, `since` spent after it. null = not set yet.
 */
export type CardDraft = {
  limit: number | null;
  closes: number | null;
  payBy: number | null;
  billed?: number | null;
  since?: number | null;
};
/** What is used of a card's limit (its Main balance, a debt); null when neither part is set. */
export const cardUsed = (c: CardDraft | undefined) =>
  c?.billed == null && c?.since == null ? null : (c?.billed ?? 0) + (c?.since ?? 0);
/**
 * A project already running: money put in someone's project before today, paying a share each round. The money in it is
 * its Main balance; `into` is the draft key of the account its shares go to.
 */
export type ProjectDraft = {
  ratePct: number;
  roundDays: number;
  startedOn: string;
  mode: NewProject['mode'];
  into: string;
};
/** `seedName` is the name it came with (null = added in this draft); a seeded account can be dropped and kept again. */
export type AccountDraft = {
  key: string;
  id: string | null;
  seedName: string | null;
  name: string;
  kind: string;
  kept: boolean;
  pockets: PocketDraft[];
  /** Only read while the kind is a card / pay later; kept when the type changes away and back. */
  card?: CardDraft;
  /** Only on a project (kind PROJECT), once its terms are set. */
  project?: ProjectDraft;
};
/** Projects come last. */
export type Draft = AccountDraft[];

export const MAX_ACCOUNTS = 20;
export const NAME_MAX = 18;
/** Kinds offered here; "Friends owe you" accounts appear on their own with the first split bill. */
export const SETUP_KINDS = [
  'BANK',
  'DEBIT_CARD',
  'EWALLET',
  'CASH',
  'CREDIT_CARD',
  'PAYLATER',
  'EXCHANGE',
];

/** A card's bill day as the setup shows it: 31 is the month's LAST day; ?? = not set. */
export const dayWord = (d: number | null) => (d === null ? '??' : d === 31 ? 'LAST' : String(d));

let seq = 0;
const key = (p: string) => `${p}${++seq}`;
const mainPocket = (id: string | null = null): PocketDraft => ({
  key: key('p'),
  id,
  name: 'Main',
  kind: 'SPENDING',
  balance: null,
  main: true,
});

// Bank first, then e-wallet, then card: the order people think of them in.
const ORDER = ['BANK', 'EWALLET', 'DEBIT_CARD', 'CASH'];
const rank = (kind: string) => ORDER.indexOf(kind) + 1 || 9;

/** The seeded workspace as a draft: everyday accounts, each with its Main pocket first. */
export function fromCatalog(accounts: Account[], envelopes: Envelope[]): Draft {
  return accounts
    .filter(a => !a.archived_at && a.kind !== 'IOU' && a.kind !== 'PROJECT')
    .sort((a, b) => rank(a.kind) - rank(b.kind))
    .map(a => {
      const own = envelopes.filter(e => e.account_id === a.id && !e.archived_at);
      const others = own
        .filter(e => e.id !== a.default_envelope_id)
        .map(
          e =>
            ({
              key: key('p'),
              id: e.id,
              name: e.name,
              kind: e.kind === 'SAVINGS' ? 'SAVINGS' : 'SPENDING',
              balance: null,
              main: false,
            }) as PocketDraft,
        );
      return {
        key: key('a'),
        id: a.id,
        seedName: a.name,
        name: a.name,
        kind: a.kind,
        kept: true,
        pockets: [mainPocket(a.default_envelope_id), ...others],
        card: { limit: a.credit_limit, closes: a.statement_day, payBy: a.due_day },
      };
    });
}

/** An account's balance is the sum of its pockets; null until at least one is set. */
export function accountBalance(a: AccountDraft): number | null {
  const set = a.pockets.filter(p => p.balance !== null);
  return set.length ? set.reduce((t, p) => t + p.balance!, 0) : null;
}

export const kept = (d: Draft) => d.filter(a => a.kept);
const map = (d: Draft, k: string, fn: (a: AccountDraft) => AccountDraft) =>
  d.map(a => (a.key === k ? fn(a) : a));

export const rename = (d: Draft, k: string, name: string) => {
  const v = name.trim().slice(0, NAME_MAX);
  return v ? map(d, k, a => ({ ...a, name: v })) : d;
};
/**
 * Into or out of a card the balance changes meaning (money held vs what is used of a limit), so it starts over;
 * a card has no pockets, so going into one drops them (undo brings them back).
 */
export const setKind = (d: Draft, k: string, kind: string) =>
  map(d, k, a => {
    if (isCard(kind) === isCard(a.kind)) return { ...a, kind };
    const main = a.pockets.find(p => p.main)!;
    return { ...a, kind, pockets: [{ ...main, balance: isCard(kind) ? cardUsed(a.card) : null }] };
  });
/** Also sets the card's Main balance to what is used (last bill + since). */
export const setCard = (d: Draft, k: string, card: CardDraft) =>
  map(d, k, a => ({
    ...a,
    card,
    pockets: a.pockets.map(p => (p.main ? { ...p, balance: cardUsed(card) } : p)),
  }));

/** A project's terms in one line: "4% · 14 DAYS". */
export const termsLine = (p: ProjectDraft) =>
  `${p.ratePct}% · ${p.roundDays} DAY${p.roundDays === 1 ? '' : 'S'}`;

/** Whether a card / pay later has its limit and both bill days (without them it has no bill). */
export const cardSet = (a: AccountDraft) => Boolean(a.card?.limit && a.card.closes && a.card.payBy);
/** Kept cards / pay later still missing their limit or a bill day: CONFIRM waits for them. */
export const cardsUnset = (d: Draft) => kept(d).filter(a => isCard(a.kind) && !cardSet(a));

export const isProject = (a: AccountDraft) => a.kind === 'PROJECT';
/** Where a project can pay: kept accounts that hold money (not a card, not another project). */
export const payable = (d: Draft) => kept(d).filter(a => !isCard(a.kind) && !isProject(a));
/** The account a project pays into; undefined until it is set, or once that account is dropped or became a card. */
export const paysInto = (d: Draft, a: AccountDraft) =>
  payable(d).find(x => x.key === a.project?.into);
/** Projects still missing their terms or an account to pay into: CONFIRM waits for them. */
export const projectsUnset = (d: Draft) => d.filter(a => isProject(a) && !paysInto(d, a));

/** The first one named like another above it: the server refuses a second one, so CONFIRM waits for a new name. */
export const sameName = (d: Draft) =>
  kept(d).find((a, i, all) => all.findIndex(b => b.name === a.name) < i);

/** Seeded accounts drop and come back; ones added in this draft are simply removed. */
export const toggle = (d: Draft, k: string) => {
  const a = d.find(x => x.key === k);
  if (!a) return d;
  return a.seedName === null
    ? d.filter(x => x.key !== k)
    : map(d, k, x => ({ ...x, kept: !x.kept }));
};

/** A new account or project of this draft; null when it is full. */
function add(d: Draft, name: string, kind: string): { draft: Draft; key: string } | null {
  if (d.length >= MAX_ACCOUNTS) return null;
  const a: AccountDraft = {
    key: key('a'),
    id: null,
    seedName: null,
    name,
    kind,
    kept: true,
    pockets: [mainPocket()],
  };
  const draft = [...d, a];
  return { draft: [...draft.filter(x => !isProject(x)), ...draft.filter(isProject)], key: a.key };
}
export const addAccount = (d: Draft) => add(d, 'New Account', 'CASH');
export function addProject(d: Draft) {
  const names = (rows: Draft) => rows.map(a => a.name);
  return add(d, nextProjectName(names(d.filter(isProject)), names(d)), 'PROJECT');
}

/** A project's name, the money in it and its terms, all at once. */
export const setProject = (
  d: Draft,
  k: string,
  { name, amount, ...project }: ProjectDraft & { name: string; amount: number },
) =>
  map(rename(d, k, name), k, a => ({
    ...a,
    project,
    pockets: a.pockets.map(p => ({ ...p, balance: amount })),
  }));

export function addPocket(d: Draft, k: string): { draft: Draft; key: string } {
  const p: PocketDraft = {
    key: key('p'),
    id: null,
    name: '',
    kind: 'SPENDING', // owner 2026-11-12: new pockets are for spending (and can take a budget)
    balance: null,
    main: false,
  };
  return {
    draft: map(d, k, a => ({
      ...a,
      pockets: [...a.pockets, { ...p, name: `Pocket ${a.pockets.length}` }],
    })),
    key: p.key,
  };
}

/** Main keeps its name and has no kind of its own; only its balance changes. */
export const editPocket = (
  d: Draft,
  k: string,
  pk: string,
  patch: Partial<Pick<PocketDraft, 'name' | 'kind' | 'balance'>>,
) =>
  map(d, k, a => ({
    ...a,
    pockets: a.pockets.map(p => {
      if (p.key !== pk) return p;
      if (p.main) return { ...p, balance: patch.balance === undefined ? p.balance : patch.balance };
      const name = patch.name?.trim().slice(0, NAME_MAX);
      return { ...p, ...patch, name: name || p.name };
    }),
  }));

export const removePocket = (d: Draft, k: string, pk: string) =>
  map(d, k, a => ({ ...a, pockets: a.pockets.filter(p => p.main || p.key !== pk) }));

/**
 * Where a pocket's (or a BALANCE's) extra money comes from when it is raised. ACCOUNT is any row that holds money:
 * another account's BALANCE or pocket, or another pocket of this account.
 */
export type Source =
  { kind: 'BALANCE' } | { kind: 'BUDGET' } | { kind: 'ACCOUNT'; account: string; pocket: string };
/** The keypad's switch: POCKET and ACCOUNT are both a picked row, listed apart. */
export type Mode = Source['kind'] | 'POCKET';

/** A row that can give money: an account's BALANCE (Main) or one of its pockets. */
export type SourceRow = {
  account: string;
  pocket: string;
  name: string;
  main: boolean;
  balance: number | null;
};
const sourceRow = (a: AccountDraft, p: PocketDraft): SourceRow => ({
  account: a.key,
  pocket: p.key,
  name: p.main ? a.name : p.name,
  main: p.main,
  balance: p.balance,
});

/** Other accounts that hold money now (not cards or projects), each BALANCE first with its pockets under it. */
export const sources = (d: Draft, k: string): SourceRow[] =>
  payable(d)
    .filter(a => a.key !== k && accountBalance(a))
    .flatMap(a =>
      [...a.pockets].sort((x, y) => Number(y.main) - Number(x.main)).map(p => sourceRow(a, p)),
    );

/** This account's other pockets that hold money. */
export const pocketSources = (a: AccountDraft, pk: string): SourceRow[] =>
  a.pockets.filter(p => !p.main && p.key !== pk && p.balance).map(p => sourceRow(a, p));

/**
 * The ways to raise a pocket (or the BALANCE), the likeliest first: only the ones that have money to give, plus new
 * money. An emptied BALANCE (Rp0) means the total is known, so another pocket gives first; a BALANCE never set (???)
 * means the pockets are still being typed in, so new money comes first.
 */
export function modesFor(d: Draft, a: AccountDraft, p: PocketDraft): Mode[] {
  const balance = a.pockets.find(x => x.main)?.balance ?? null;
  const has: Record<Mode, boolean> = {
    BALANCE: !p.main && Boolean(balance),
    POCKET: pocketSources(a, p.key).length > 0,
    BUDGET: true,
    ACCOUNT: sources(d, a.key).length > 0,
  };
  const order: Mode[] =
    p.main || balance === null
      ? ['BUDGET', 'POCKET', 'ACCOUNT']
      : ['BALANCE', 'POCKET', 'BUDGET', 'ACCOUNT'];
  return order.filter(m => has[m]);
}

/** What a source row holds now (null when it is gone). */
export function sourceHas(d: Draft, k: string, s: Source): { name: string; have: number } | null {
  if (s.kind === 'BUDGET') return null;
  const a = d.find(x => x.key === (s.kind === 'ACCOUNT' ? s.account : k));
  const p =
    s.kind === 'ACCOUNT' ? a?.pockets.find(x => x.key === s.pocket) : a?.pockets.find(x => x.main);
  if (!a || !p) return null;
  const owner = a.name.endsWith('s') ? `${a.name}'` : `${a.name}'s`;
  const name = p.main ? `${owner} balance` : a.key === k ? p.name : `${a.name} · ${p.name}`;
  return { name, have: p.balance ?? 0 };
}

/**
 * Sets a pocket (or the BALANCE) to `amount`. Raising takes the extra from `source`: this BALANCE, a picked row
 * (another pocket or account), or nowhere (new money); `short` when the source has less. Lowering a pocket gives the
 * difference back to this BALANCE; the BALANCE itself just takes the number. Null = back to ??? (a pocket's money goes
 * back first).
 */
export function setAmount(
  d: Draft,
  k: string,
  pk: string,
  amount: number | null,
  source: Source,
): { draft: Draft } | { short: { name: string; have: number } } {
  const a = d.find(x => x.key === k);
  const p = a?.pockets.find(x => x.key === pk);
  if (!a || !p) return { draft: d };
  const delta = (amount ?? 0) - (p.balance ?? 0);
  const set = (x: Draft, ak: string, pkk: string, f: (b: number | null) => number | null) =>
    x.map(acc =>
      acc.key !== ak
        ? acc
        : {
            ...acc,
            pockets: acc.pockets.map(q => (q.key === pkk ? { ...q, balance: f(q.balance) } : q)),
          },
    );
  let next = set(d, k, pk, () => amount);
  const main = a.pockets.find(x => x.main)!;
  if (delta < 0 && !p.main) next = set(next, k, main.key, b => (b ?? 0) - delta);
  if (delta > 0 && source.kind !== 'BUDGET' && !(p.main && source.kind === 'BALANCE')) {
    const from = sourceHas(d, k, source);
    if (!from || from.have < delta) return { short: from ?? { name: 'That', have: 0 } };
    const [ak, pkk] = source.kind === 'ACCOUNT' ? [source.account, source.pocket] : [k, main.key];
    next = set(next, ak, pkk, b => (b ?? 0) - delta);
  }
  return { draft: next };
}

/** Deletes a pocket; `back` returns its money to the account's BALANCE, else the account total drops by it. */
export function deletePocket(d: Draft, k: string, pk: string, back: boolean): Draft {
  const p = d.find(a => a.key === k)?.pockets.find(x => x.key === pk);
  const next = removePocket(d, k, pk);
  if (!back || !p?.balance) return next;
  return map(next, k, a => ({
    ...a,
    pockets: a.pockets.map(x => (x.main ? { ...x, balance: (x.balance ?? 0) + p.balance! } : x)),
  }));
}
