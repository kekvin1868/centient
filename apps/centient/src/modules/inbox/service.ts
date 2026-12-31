// Inbox use cases: bring payments in (a CSV import, or the text read from a photo), review them (add as a new
// entry, link to the entry that is already there, or dismiss), and undo a whole import.
import type { ServiceDeps } from '../../context';
import {
  amountIn,
  appKey,
  appOf,
  type BannerApp,
  pairUp,
  readAnyBanner,
  readBanner,
  readPayment,
} from '../../domain/banner';
import { addDays, jakartaToday, realDay } from '../../domain/cycle';
import { PAYOUT_DAYS, payoutTwins, suggestDuplicates } from '../../domain/inbox';
import { DomainError } from '../../domain/ledger';
import { readReceipt } from '../../domain/receipt';
import { money } from '../../domain/reminders';
import type { Snapshot } from '../../lib/catalog';
import type { Command } from '../../lib/schemas';
import type { AutoLogApp, InboxItem, WaitingBanner } from '../../repos/inbox';
import type { PayoutRow } from '../../repos/projects';
import type { AccountsService } from '../accounts/service';
import type { LedgerService } from '../ledger/service';
import { canHold, type Payout, type ProjectsService } from '../projects/service';
import { unpay } from '../recurring/advance';

type Row = {
  date: string;
  /** Signed: below zero is money out. */
  amount: number;
  merchant?: string;
  note?: string;
  accountId: string;
  categoryId?: string | null;
};

// D1 takes a batch of statements at a time; the ledger takes 50 commands. Both stay well inside their limits.
const INSERT_BATCH = 100;
const LEDGER_BATCH = 50;
const REVIEW_LIMIT = 500;
// The banners of one top-up land within a minute; ten leaves room for a slow phone.
const PAIR_MINUTES = 10;
/** How long a skipped banner is kept: in the list until the next 3-hourly clear, then in its History (src/cron.ts). */
export const MISS_DAYS = 7;
const DAY_MS = 86_400_000;
/** A moment as SQLite writes datetime('now'): `YYYY-MM-DD HH:MM:SS`, UTC. */
export const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
type Stored = InboxItem & { suggested: string | null };
type Reviewed = Stored & {
  /** Payouts already marked PAID that this money looks like (several = one transfer for several projects). */
  payouts: PayoutRow[];
  /** A running project could have paid this: its card asks "Normal income" or "From a project". */
  payable: boolean;
};
/**
 * What "Add all" takes: a payment with nothing missing that looks like no saved entry. A top-up's paired banners
 * wait for Yes / No: added one by one they would count as spending and income. Money a project may have paid waits
 * for its answer too: added as income, its round would stay open and pay a second time.
 */
const addable = (i: Reviewed) =>
  !i.suggested &&
  !i.payouts.length &&
  !i.payable &&
  !i.pair_id &&
  i.kind === 'TRANSACTION' &&
  i.amount !== null &&
  i.account_id !== null;
const chunks = <T>(rows: T[], size: number) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
    rows.slice(i * size, (i + 1) * size),
  );

export function createInboxService({
  ws,
  now,
  repos,
  catalog,
  ledger,
  accounts,
  projects,
}: ServiceDeps & {
  ledger: LedgerService;
  accounts: AccountsService;
  projects: ProjectsService;
}) {
  /**
   * Money that came in, held next to the projects: which could have paid it, and which payouts already marked PAID it
   * looks like. Worked out on every read, so PAID tapped after the card came counts too.
   */
  async function besideProjects(items: Stored[]): Promise<Reviewed[]> {
    const days = items
      .filter(i => i.kind === 'TRANSACTION' && !i.pair_id && (i.amount ?? 0) > 0)
      .map(i => i.occurred_at)
      .sort();
    if (!days.length) return items.map(i => ({ ...i, payouts: [], payable: false }));
    const [c, all, logged] = await Promise.all([
      catalog.load(),
      repos.projects.list(ws),
      repos.projects.payouts(
        ws,
        addDays(days[0], -PAYOUT_DAYS),
        addDays(days.at(-1)!, PAYOUT_DAYS),
      ),
    ]);
    const open = all.projects.flatMap(p => {
      const round = all.rounds.find(r => r.project_id === p.account_id && !r.paid_on);
      return round && !p.closed_on ? [{ currency: p.currency_code, from: round.starts_on }] : [];
    });
    // A payout is offered to one card only, like a saved entry. One that has its card is offered again only to a card
    // from another source: a notification and a spreadsheet tell of the same money, two notifications of two payments.
    const taken = new Set<string>();
    return items.map(i => {
      if (i.kind !== 'TRANSACTION' || i.pair_id || i.amount === null || i.amount <= 0)
        return { ...i, payouts: [], payable: false };
      const payouts = i.suggested
        ? []
        : payoutTwins(
            { accountId: i.account_id, amount: i.amount, date: i.occurred_at },
            logged
              .filter(p => !taken.has(p.round_id) && p.card_source !== i.source)
              .map(p => ({ ...p, accountId: p.account_id })),
          );
      for (const p of payouts) taken.add(p.round_id);
      const account = c.accounts.find(a => a.id === i.account_id);
      const payable =
        !!account &&
        canHold(account.kind) &&
        open.some(o => o.currency === account.currency_code && o.from <= i.occurred_at);
      return { ...i, payouts, payable };
    });
  }

  async function reviewable(id: string): Promise<Stored> {
    const item = await repos.inbox.get(ws, id);
    if (!item) throw new DomainError('NOT_FOUND', 'Not in the Inbox');
    if (item.status !== 'REVIEW') throw new DomainError('INBOX_DONE', 'Already reviewed');
    return item;
  }

  /** The category kind an amount needs: money out is spending, money in is income. */
  const kindOf = (amount: number) => (amount < 0 ? 'EXPENSE' : 'INCOME');

  /** An item with everything an entry needs; a photo may lack its amount or its account. */
  function complete(item: InboxItem): InboxItem & { amount: number; account_id: string } {
    if (item.amount === null || item.account_id === null)
      throw new DomainError('INBOX_INCOMPLETE', 'Open it and fill in what is missing first');
    return { ...item, amount: item.amount, account_id: item.account_id };
  }

  /** The entry an item becomes; without a category it goes to "Other" (or "Other income"), like quick add. */
  function commandOf(c: Snapshot, raw: InboxItem): Command {
    const item = complete(raw);
    const fallback = c.categoryByName(item.amount < 0 ? 'Other' : 'Other income');
    const categoryId = item.category_id ?? fallback?.id;
    if (!categoryId) throw new DomainError('NO_CATEGORY', 'Pick a category for this one first');
    return {
      type: kindOf(item.amount),
      accountId: item.account_id,
      categoryId,
      amount: Math.abs(item.amount),
      date: item.occurred_at,
      merchant: item.merchant ?? undefined,
      note: item.note ?? undefined,
    };
  }

  /**
   * Saves these items as entries and marks them SAVED, each ledger batch with its marks in one write.
   * `as` is the entry to save instead of the item's own reading (the owner corrected it in the form).
   */
  async function addItems(items: InboxItem[], as?: Command) {
    const c = await catalog.load();
    for (const batch of chunks(items, LEDGER_BATCH)) {
      const { ids, stmts } = await ledger.recordStatements(batch.map(i => as ?? commandOf(c, i)));
      await repos.batch([
        ...stmts,
        ...batch.map((item, k) =>
          repos.inbox.updateStatement(ws, item.id, { status: 'SAVED', entry_id: ids[k] }),
        ),
      ]);
    }
    return items.length;
  }

  /** The saved entry one new payment looks like (same account and amount, a day either side), or null. */
  async function savedTwin(accountId: string | null, amount: number, date: string) {
    const lines = await repos.inbox.lines(ws, addDays(date, -1), addDays(date, 1));
    const [twin] = suggestDuplicates(
      [{ accountId, amount, date }],
      lines.map(l => ({
        entryId: l.entry_id,
        accountId: l.account_id,
        amount: l.amount,
        day: l.day,
      })),
    );
    return twin;
  }

  /** The account picked for an app's banners in Settings, or null when none is (or it was hidden or deleted since). */
  const accountOf = (c: Snapshot, apps: AutoLogApp[], app: string | null) => {
    const id = apps.find(a => a.app === app)?.account_id;
    return (id && c.accounts.find(a => a.id === id && !a.archived_at)) || null;
  };

  /** The app of a banner no known sentence names, of those on the person's list. */
  const likelyApp = (text: string, apps: AutoLogApp[]) =>
    appOf(
      text,
      apps.map(a => a.app),
    );

  /** A waiting banner with what its sentence says (its kind, the bank of a top-up). */
  const readBack = (b: WaitingBanner) => {
    const r = readAnyBanner(b.raw_text)?.banner ?? readPayment(b.raw_text);
    return {
      ...b,
      app: b.app ?? '',
      pairId: b.pair_id,
      kind: r?.kind ?? 'PAYMENT',
      bank: r?.bank ?? null,
      amount: b.amount ?? 0,
    };
  };

  const view = (i: Reviewed) => {
    const [date, merchant] = i.suggested?.split('|') ?? [];
    return {
      id: i.id,
      source: i.source,
      kind: i.kind,
      importId: i.import_id,
      date: i.occurred_at,
      amount: i.amount,
      merchant: i.merchant,
      note: i.note,
      accountId: i.account_id,
      categoryId: i.category_id,
      app: i.app,
      pairId: i.pair_id,
      /** Grows with each arrival: above the last one seen = new since the Inbox was opened. */
      seq: i.seq,
      /** The saved entry this one looks like, if it is still there. */
      suggested: i.suggested ? { entryId: i.suggested_entry_id!, date, merchant } : null,
      /** The payouts already marked PAID it looks like: whose, and the day. */
      payouts: i.payouts.length
        ? { date: i.payouts[0].day, projects: i.payouts.map(p => p.project) }
        : null,
      /** A running project could have paid this. */
      payable: i.payable,
    };
  };

  return {
    /**
     * Brings parsed CSV rows in as REVIEW items sharing one import id, each with the saved entry it may
     * duplicate. Importing the same file again adds nothing: a row is known by its account, day, amount,
     * merchant and its place among identical rows.
     */
    async importRows(rows: Row[]) {
      const c = await catalog.load();
      for (const r of rows) {
        if (!realDay(r.date)) throw new DomainError('VALIDATION', `${r.date} is not a real date`);
        if (c.account(r.accountId).row.kind === 'IOU')
          throw new DomainError('INBOX_ACCOUNT', "Payments can't be imported into a person's tab");
        if (r.categoryId) c.category(r.categoryId, kindOf(r.amount));
      }
      const days = rows.map(r => r.date).sort();
      const lines = await repos.inbox.lines(ws, addDays(days[0], -1), addDays(days.at(-1)!, 1));
      const suggested = suggestDuplicates(
        rows,
        lines.map(l => ({
          entryId: l.entry_id,
          accountId: l.account_id,
          amount: l.amount,
          day: l.day,
        })),
      );
      const importId = crypto.randomUUID();
      const seen = new Map<string, number>();
      const items = rows.map((r, k) => {
        const merchant = r.merchant?.trim() || null;
        const same = `${r.accountId}|${r.date}|${r.amount}|${merchant?.toLowerCase() ?? ''}`;
        const nth = seen.get(same) ?? 0;
        seen.set(same, nth + 1);
        return {
          source: 'CSV',
          import_id: importId,
          content_hash: `csv|${same}|${nth}`,
          amount: r.amount,
          occurred_at: r.date,
          merchant,
          note: r.note?.trim() || null,
          account_id: r.accountId,
          category_id: r.categoryId ?? null,
          suggested_entry_id: suggested[k],
        };
      });
      let added = 0;
      for (const batch of chunks(repos.inbox.insertStatements(ws, items), INSERT_BATCH))
        for (const r of await repos.batch(batch)) added += r.meta.changes;
      return { importId, added, skipped: rows.length - added };
    },

    /**
     * Brings in one payment from the text the phone read off a photo or a screenshot (`contentHash` names the
     * picture). The rules in domain/receipt make a draft; it always waits for review. The same picture or the
     * same reference number again is refused (a UNIQUE error, sent as 409 DUPLICATE).
     */
    async capture(i: {
      source: 'UPLOAD' | 'SCREENSHOT' | 'TEXT';
      rawText: string;
      contentHash?: string;
      accountId?: string | null;
    }) {
      const c = await catalog.load();
      const account = i.accountId ? c.account(i.accountId) : null;
      if (account?.row.kind === 'IOU')
        throw new DomainError('INBOX_ACCOUNT', "A payment can't be read into a person's tab");
      const today = jakartaToday(now());
      const r = readReceipt(i.rawText, today, account?.currency);
      const date = r.date ?? today;
      // A balance is what the screen shows (kept as read); a payment is signed by its direction.
      const amount =
        r.amount === null || r.kind === 'BALANCE' || r.direction === 'IN' ? r.amount : -r.amount;
      const suggested =
        amount !== null && r.kind === 'TRANSACTION'
          ? await savedTwin(account?.id ?? null, amount, date)
          : null;
      const id = crypto.randomUUID();
      const [insert] = repos.inbox.insertStatements(
        ws,
        [
          {
            id,
            source: i.source,
            kind: r.kind,
            import_id: null,
            content_hash: i.contentHash ? `img|${i.contentHash}` : null,
            external_ref: r.reference ?? undefined,
            amount,
            occurred_at: date,
            merchant: r.merchant,
            note: null,
            account_id: account?.id ?? null,
            category_id: null,
            suggested_entry_id: suggested,
            raw_text: i.rawText,
          },
        ],
        false,
      );
      await insert.run();
      return { id, kind: r.kind, read: r.amount !== null };
    },

    /**
     * Brings in one payment from an app's notification (the phone's Shortcut sends the banner's text). The known
     * sentences are read first, each app's in turn when the phone doesn't say which app it was, then the words any
     * app's finished payment uses (domain/banner). Anything else is `ignored`; of those, one that names an amount is
     * kept a week as skipped (it may be a payment in words not known yet), the rest (points, news) leave nothing. The
     * account is the one picked for that app in Settings; the card asks when the app can't be told. It waits for
     * review. A top-up's three banners pair into one move: the
     * first says `review`, those that join it `paired` (the phone stays quiet). `at`: when the phone caught it; the
     * same banner sent again with the same `at` is a 409 DUPLICATE.
     */
    async banner(i: { app?: BannerApp; text: string; at?: string }) {
      const caught = i.at ? Date.parse(i.at) : now();
      const [c, apps] = await Promise.all([catalog.load(), repos.inbox.apps(ws)]);
      const known = i.app
        ? { app: i.app, banner: readBanner(i.app, i.text) }
        : readAnyBanner(i.text);
      const b = known?.banner ?? readPayment(i.text);
      // '' = from a notification, but no telling which app's.
      const app = known?.app ?? likelyApp(i.text, apps) ?? '';
      if (!b) {
        if (amountIn(i.text) !== null)
          await repos.inbox.keepMiss(ws, {
            app: app || null,
            text: i.text,
            content_hash: `${i.at ?? caught}|${i.text}`,
            caught_at: sqlTime(caught),
          });
        return { status: 'ignored' as const };
      }
      const account = accountOf(c, apps, app);
      const date = jakartaToday(caught);
      const amount = b.direction === 'OUT' ? -b.amount : b.amount;
      const suggested = await savedTwin(account?.id ?? null, amount, date);
      const recent = (
        await repos.inbox.recentBanners(ws, sqlTime(caught - PAIR_MINUTES * 60_000))
      ).map(readBack);
      const id = crypto.randomUUID();
      const pair = pairUp({ id, app, amount, pairId: null, kind: b.kind, bank: b.bank }, recent);
      const [insert] = repos.inbox.insertStatements(
        ws,
        [
          {
            id,
            source: 'TEXT',
            app,
            import_id: null,
            content_hash: i.at ? `banner|${app}|${i.at}|${i.text}` : null,
            amount,
            occurred_at: date,
            merchant: b.merchant,
            note: b.note,
            account_id: account?.id ?? null,
            category_id: null,
            suggested_entry_id: suggested,
            raw_text: i.text,
            created_at: sqlTime(caught),
          },
        ],
        false,
      );
      await repos.batch([
        insert,
        ...(pair?.ids.map(x => repos.inbox.updateStatement(ws, x, { pair_id: pair.pairId })) ?? []),
      ]);
      const summary = `${money(b.amount, 'IDR')}${b.merchant ? ` · ${b.merchant}` : b.note ? ` · ${b.note}` : ''}`;
      // A fee next to its top-up stays quiet on the phone too: the bank's side is on its way to make the move.
      const joins =
        (pair && pair.pairId !== id) ||
        (b.kind === 'FEE' && recent.some(r => r.kind === 'TOPUP' && r.app === app));
      return {
        status: joins ? ('paired' as const) : ('review' as const),
        id,
        summary,
      };
    },

    /**
     * Settings → Auto-log payments: the last payment caught from a banner (whatever became of it), and the banners
     * of the last week that named an amount but were no payment: still in the Skipped list, or `cleared` to its
     * History by the 3-hourly job.
     */
    async banners() {
      const [last, misses] = await Promise.all([
        repos.inbox.lastCaught(ws),
        repos.inbox.misses(ws, sqlTime(now() - MISS_DAYS * DAY_MS)),
      ]);
      return {
        last: last && {
          amount: last.amount,
          merchant: last.merchant,
          note: last.note,
          app: last.app,
          caughtAt: last.caught_at,
        },
        misses: misses.map(m => ({
          id: m.id,
          app: m.app,
          text: m.text,
          caughtAt: m.caught_at,
          amount: amountIn(m.text),
          cleared: m.cleared_at !== null,
        })),
      };
    },

    /**
     * Add on a skipped banner, Restore on one in the History: a card with its amount as money out (most such banners
     * are payments; the card can be edited) on the account picked for its likely app, waiting for review. The banner
     * leaves the list.
     */
    async addMiss(missId: string) {
      const m = await repos.inbox.miss(ws, missId);
      if (!m) throw new DomainError('NOT_FOUND', 'That notification is no longer kept');
      const found = amountIn(m.text);
      if (!found) throw new DomainError('INBOX_INCOMPLETE', 'No amount in that notification');
      const [c, apps] = await Promise.all([catalog.load(), repos.inbox.apps(ws)]);
      const account = accountOf(c, apps, m.app);
      const caught = Date.parse(m.caught_at);
      const date = jakartaToday(caught);
      const amount = -found;
      const id = crypto.randomUUID();
      const [insert] = repos.inbox.insertStatements(
        ws,
        [
          {
            id,
            source: 'TEXT',
            app: m.app ?? '',
            import_id: null,
            content_hash: `miss|${m.id}`,
            amount,
            occurred_at: date,
            merchant: null,
            note: m.text.replace(/\s+/g, ' ').trim().slice(0, 120),
            account_id: account?.id ?? null,
            category_id: null,
            suggested_entry_id: await savedTwin(account?.id ?? null, amount, date),
            raw_text: m.text,
            created_at: sqlTime(caught),
          },
        ],
        false,
      );
      await repos.batch([insert, repos.inbox.removeMissStatement(ws, m.id)]);
      return { id };
    },

    /**
     * "Yes, a move": a top-up's banners become one transfer (bank → e-wallet) and, when its fee came too, a
     * Fees & Interests expense on the e-wallet. All of them are marked SAVED.
     */
    async move(id: string) {
      const item = await reviewable(id);
      if (!item.pair_id) throw new DomainError('NOT_A_MOVE', 'This payment is on its own');
      const pairId = item.pair_id;
      const members = (await repos.inbox.pairOf(ws, pairId)).map(readBack);
      const topup = members.find(m => m.id === pairId);
      const out = members.find(m => m.kind === 'PAYMENT' && m.amount < 0);
      const fee = members.find(m => m.kind === 'FEE');
      if (!topup || !out) throw new DomainError('NOT_A_MOVE', 'Both sides of the move are needed');
      if (!out.account_id || !topup.account_id)
        throw new DomainError('INBOX_INCOMPLETE', 'Pick an account for each app in Settings first');
      const c = await catalog.load();
      const cmds: Command[] = [
        {
          type: 'TRANSFER',
          fromAccountId: out.account_id,
          toAccountId: topup.account_id,
          amount: topup.amount,
          date: topup.occurred_at,
          note: 'Top up',
        },
      ];
      if (fee)
        cmds.push({
          type: 'EXPENSE',
          accountId: topup.account_id,
          categoryId: c.fees().id,
          amount: -fee.amount,
          date: fee.occurred_at,
          note: 'Top up fee',
        });
      const { ids, stmts } = await ledger.recordStatements(cmds);
      await repos.batch([
        ...stmts,
        ...[out, topup].map(m =>
          repos.inbox.updateStatement(ws, m.id, { status: 'SAVED', entry_id: ids[0] }),
        ),
        ...(fee
          ? [repos.inbox.updateStatement(ws, fee.id, { status: 'SAVED', entry_id: ids[1] })]
          : []),
      ]);
    },

    /** "No, 2 payments": the banners of a top-up wait as cards of their own again. */
    async unpair(id: string) {
      const item = await reviewable(id);
      if (item.pair_id) await repos.inbox.unpairStatement(ws, item.pair_id).run();
    },

    /**
     * What waits for review (the oldest 500; `capped` when there are more), how many cards in all, how many
     * "Add all" would take of those shown, and the latest imports.
     */
    async list() {
      const [rows, waiting, imports] = await Promise.all([
        repos.inbox.review(ws, { limit: REVIEW_LIMIT + 1 }),
        repos.inbox.count(ws),
        repos.inbox.imports(ws),
      ]);
      const items = await besideProjects(rows.slice(0, REVIEW_LIMIT));
      return {
        ...waiting,
        capped: rows.length > REVIEW_LIMIT,
        addable: items.filter(addable).length,
        items: items.map(view),
        imports,
      };
    },

    count: () => repos.inbox.count(ws),

    /** The apps payments are caught from, each with its account (null when none is picked, or it is gone). */
    async apps() {
      const [c, apps] = await Promise.all([catalog.load(), repos.inbox.apps(ws)]);
      return apps.map(a => ({ app: a.app, accountId: accountOf(c, apps, a.app)?.id ?? null }));
    },

    /** Adds an app to that list, or changes the account its payments go to. */
    async saveApp(name: string, accountId: string | null) {
      if (
        accountId &&
        ['IOU', 'PROJECT'].includes((await catalog.load()).account(accountId).row.kind)
      )
        throw new DomainError('INBOX_ACCOUNT', 'Pick an account you pay from');
      await repos.inbox.saveApp(ws, { app: appKey(name), account_id: accountId });
    },

    removeApp: (name: string) => repos.inbox.removeApp(ws, appKey(name)),

    /** Changes the category an item will be added with (null = decide when adding), or the account it is for. */
    async update(id: string, i: { categoryId?: string | null; accountId?: string }) {
      const item = await reviewable(id);
      const c = await catalog.load();
      if (i.categoryId && item.amount !== null) c.category(i.categoryId, kindOf(item.amount));
      if (i.accountId && c.account(i.accountId).row.kind === 'IOU')
        throw new DomainError('INBOX_ACCOUNT', "A payment can't go into a person's tab");
      const patch: Partial<InboxItem> = {};
      if (i.categoryId !== undefined) patch.category_id = i.categoryId;
      if (i.accountId !== undefined) patch.account_id = i.accountId;
      if (Object.keys(patch).length) await repos.inbox.updateStatement(ws, id, patch).run();
    },

    /**
     * Add: the item becomes a new entry (`as`: the entry the owner made of it in the form). A balance check
     * instead sets its account to the balance read, like Update balance.
     */
    async add(id: string, as?: Command) {
      const item = await reviewable(id);
      if (item.kind === 'TRANSACTION') return void (await addItems([item], as));
      const { account_id, amount } = complete(item);
      // ponytail: two writes, not one. A retry after the first sets the same balance again, which changes nothing.
      await accounts.reconcile(account_id, { actual: amount });
      await repos.inbox.updateStatement(ws, id, { status: 'SAVED' }).run();
    },

    /**
     * "From a project": the money is the payout of one project, or of several paid by one transfer. Every payout and
     * the item's mark are one write. No entry id is kept on the item: the entries belong to the projects, so undoing
     * an import leaves them (Take back on the project's page undoes a payout).
     */
    async paid(id: string, payouts: Payout[]) {
      const item = await reviewable(id);
      if (item.kind !== 'TRANSACTION')
        throw new DomainError('INBOX_BALANCE', 'A balance check is not a payout');
      const { stmts } = await projects.payoutStatements(payouts, item.id);
      await repos.batch([...stmts, repos.inbox.updateStatement(ws, item.id, { status: 'SAVED' })]);
    },

    /** Link: the item is what was suggested, an entry or payouts already marked PAID; nothing new is saved. */
    async link(id: string) {
      const item = await reviewable(id);
      if (!item.suggested) {
        // Read with the rest of the list: a payout is offered to one card only.
        const items = await besideProjects(await repos.inbox.review(ws, { limit: REVIEW_LIMIT }));
        const payouts = items.find(i => i.id === id)?.payouts ?? [];
        if (!payouts.length) throw new DomainError('NO_SUGGESTION', 'Nothing to link this to');
        await repos.batch([
          repos.projects.claimStatement(
            ws,
            payouts.map(p => p.round_id),
            id,
          ),
          repos.inbox.updateStatement(ws, id, { status: 'SAVED' }),
        ]);
        return;
      }
      await repos.inbox
        .updateStatement(ws, id, { status: 'SAVED', entry_id: item.suggested_entry_id })
        .run();
    },

    async dismiss(id: string) {
      await reviewable(id);
      await repos.inbox.updateStatement(ws, id, { status: 'DISMISSED' }).run();
    },

    /**
     * "Add all unmatched": every `addable` waiting item (of one import when given) becomes an entry.
     */
    async addAll(importId?: string) {
      let added = 0;
      // The list is capped, so keep going until nothing unmatched is left.
      for (;;) {
        const items = (
          await besideProjects(await repos.inbox.review(ws, { importId, limit: REVIEW_LIMIT }))
        ).filter(addable);
        if (!items.length) return added;
        added += await addItems(items);
      }
    },

    /**
     * Undo an import: its items go, and so do the entries it created (linked entries were there before and stay). A
     * created entry since turned into a split bill lets go of its Paid backs: that money did arrive, so it stays.
     */
    async undoImport(importId: string) {
      const imports = await repos.inbox.imports(ws);
      if (!imports.some(i => i.id === importId))
        throw new DomainError('NOT_FOUND', 'Import not found');
      const entries = await repos.inbox.addedBy(ws, importId);
      // Read before any entry goes, so bills paid by several of them walk back together.
      const back = await unpay(repos, ws, entries);
      for (const batch of chunks(entries, LEDGER_BATCH))
        await repos.batch(batch.flatMap(id => repos.entries.removeStatements(ws, id)));
      await repos.batch([
        ...back,
        repos.entries.unlinkBills(ws),
        repos.inbox.removeImportStatement(ws, importId),
      ]);
      return { removedEntries: entries.length };
    },
  };
}
