// What CONFIRM sends, as plain steps. Each step has a stable id, so a save that fails halfway can be retried and
// skips what already went through. New accounts and pockets are referred to by draft key until they exist.
import { isCard } from '../../../../../src/domain/recurring';
import { accountBalance, isProject, kept, type Draft, type ProjectDraft } from './draft';

type AccountPatch = {
  name?: string;
  kind?: string;
  credit_limit?: number;
  statement_day?: number;
  due_day?: number;
};

export type Step =
  | { id: string; op: 'deleteAccount'; accountId: string }
  | { id: string; op: 'patchAccount'; accountId: string; json: AccountPatch }
  | {
      id: string;
      op: 'createAccount';
      accountKey: string;
      name: string;
      kind: string;
      card?: { creditLimit: number; statementDay: number; dueDay: number };
    }
  | { id: string; op: 'patchPocket'; pocketId: string; name: string }
  | {
      id: string;
      op: 'createPocket';
      accountKey: string;
      pocketKey: string;
      name: string;
      kind: string;
    }
  /** The account's total becomes its opening balance, which lands in Main; a card's `billed` part is on its last bill. */
  | { id: string; op: 'setBalance'; accountKey: string; actual: number; billed?: number }
  /** Then each other pocket's share moves out of Main, all in one request. */
  | {
      id: string;
      op: 'allocate';
      moves: { accountKey: string; pocketKey: string; amount: number }[];
    }
  /** A project already running: it pays into an account of this same draft (`into` is its key). */
  | ({
      id: string;
      op: 'createProject';
      accountKey: string;
      name: string;
      amount: number;
    } & ProjectDraft)
  | { id: string; op: 'finish' };

/** Order matters: deletes free names before renames and new accounts reuse them. */
export function toSteps(all: Draft): Step[] {
  const draft = all.filter(a => !isProject(a));
  const steps: Step[] = [];
  for (const a of draft)
    if (a.id && !a.kept) steps.push({ id: `del:${a.key}`, op: 'deleteAccount', accountId: a.id });
  for (const a of kept(draft)) {
    if (!a.id) continue;
    const json: AccountPatch = {};
    if (a.name !== a.seedName) json.name = a.name;
    json.kind = a.kind; // cheap to resend, and the seed's kind isn't kept in the draft
    if (isCard(a.kind) && a.card)
      Object.assign(json, {
        credit_limit: a.card.limit!,
        statement_day: a.card.closes!,
        due_day: a.card.payBy!,
      });
    steps.push({ id: `acc:${a.key}`, op: 'patchAccount', accountId: a.id, json });
  }
  for (const a of kept(draft))
    if (!a.id)
      steps.push({
        id: `new:${a.key}`,
        op: 'createAccount',
        accountKey: a.key,
        name: a.name,
        kind: a.kind,
        ...(isCard(a.kind) &&
          a.card && {
            card: {
              creditLimit: a.card.limit!,
              statementDay: a.card.closes!,
              dueDay: a.card.payBy!,
            },
          }),
      });
  for (const a of kept(draft)) {
    for (const p of a.pockets) {
      if (p.main) continue;
      if (p.id) steps.push({ id: `pk:${p.key}`, op: 'patchPocket', pocketId: p.id, name: p.name });
      else
        steps.push({
          id: `npk:${p.key}`,
          op: 'createPocket',
          accountKey: a.key,
          pocketKey: p.key,
          name: p.name,
          kind: p.kind,
        });
    }
  }
  const moves: { accountKey: string; pocketKey: string; amount: number }[] = [];
  for (const a of kept(draft)) {
    const total = accountBalance(a);
    if (!total) continue;
    // A card's or pay later's amount is what's owed: a negative balance, kept whole in Main.
    if (isCard(a.kind)) {
      const billed = a.card?.billed ?? 0;
      steps.push({
        id: `bal:${a.key}`,
        op: 'setBalance',
        accountKey: a.key,
        actual: -total,
        ...(billed > 0 && { billed }),
      });
      continue;
    }
    steps.push({ id: `bal:${a.key}`, op: 'setBalance', accountKey: a.key, actual: total });
    for (const p of a.pockets)
      if (!p.main && p.balance)
        moves.push({ accountKey: a.key, pocketKey: p.key, amount: p.balance });
  }
  if (moves.length) steps.push({ id: 'allocate', op: 'allocate', moves });
  // Last: the accounts they pay into exist by now.
  for (const a of all)
    if (a.project)
      steps.push({
        id: `prj:${a.key}`,
        op: 'createProject',
        accountKey: a.key,
        name: a.name,
        amount: accountBalance(a)!,
        ...a.project,
      });
  steps.push({ id: 'finish', op: 'finish' });
  return steps;
}
