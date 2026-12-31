// Inbox items: payments waiting for the owner's OK, and the read over the ledger that finds an entry one of
// them may duplicate.
import { all, uid, updateStatement } from './sql';

export type InboxItem = {
  id: string;
  source: string;
  kind: 'TRANSACTION' | 'BALANCE';
  status: 'REVIEW' | 'SAVED' | 'DISMISSED';
  import_id: string | null;
  /** Signed: below zero is money out. null = a photo whose amount could not be read. */
  amount: number | null;
  occurred_at: string;
  merchant: string | null;
  note: string | null;
  /** null = a photo taken with no account picked. */
  account_id: string | null;
  category_id: string | null;
  suggested_entry_id: string | null;
  entry_id: string | null;
  /** The app whose notification brought it in (MYBCA, OVO, "GoPay"; '' = not known which); null for a photo or a CSV row. */
  app: string | null;
  /** The top-up item this banner moves money with (bank out, e-wallet in, fee); null = on its own. */
  pair_id: string | null;
  /** The order items came in, for telling the ones that arrived since the Inbox was last opened. */
  seq: number;
};
export type NewInboxItem = Pick<
  InboxItem,
  | 'source'
  | 'import_id'
  | 'amount'
  | 'occurred_at'
  | 'merchant'
  | 'note'
  | 'account_id'
  | 'category_id'
  | 'suggested_entry_id'
> & {
  content_hash: string | null;
  kind?: InboxItem['kind'];
  external_ref?: string;
  raw_text?: string;
  app?: string;
  /** `YYYY-MM-DD HH:MM:SS` UTC, like SQLite's datetime('now'); a banner sets it from the clock it was caught by. */
  created_at?: string;
};
/** A banner still waiting, as pairing reads it back: its sentence is read again for its kind. */
export type WaitingBanner = Pick<
  InboxItem,
  'id' | 'app' | 'amount' | 'pair_id' | 'account_id' | 'occurred_at'
> & {
  raw_text: string;
};

/** A banner that names an amount but is no payment (a promo with a price): kept a week in case it was one. */
export type BannerMiss = {
  id: string;
  /** Which of the person's apps it most likely came from (domain/banner `appOf`); null when that can't be told. */
  app: string | null;
  text: string;
  /** ISO, UTC (stored as `YYYY-MM-DD HH:MM:SS`, like datetime('now')). */
  caught_at: string;
  /** When the 3-hourly clear moved it to the History (src/cron.ts); null = still in the list. */
  cleared_at: string | null;
};
/** An app on the Auto-log payments list, and the account its payments go to (null = not picked yet). */
export type AutoLogApp = { app: string; account_id: string | null };
const CAUGHT_AT = "strftime('%Y-%m-%dT%H:%M:%SZ', caught_at) AS caught_at";

const COLUMNS =
  'i.id, i.source, i.kind, i.status, i.import_id, i.amount, i.occurred_at, i.merchant, i.note, i.account_id, i.category_id, i.suggested_entry_id, i.entry_id, i.app, i.pair_id, i.rowid AS seq';
// The suggested entry as it is now: gone (deleted since) reads as no suggestion.
const SUGGESTED = `(SELECT substr(t.occurred_at, 1, 10) || '|' || COALESCE(t.merchant, '') FROM transactions t
  WHERE t.group_id = i.suggested_entry_id AND t.deleted_at IS NULL ORDER BY t.rowid LIMIT 1) AS suggested`;
const BANNER_COLUMNS = 'id, app, amount, pair_id, account_id, occurred_at, raw_text';
const PATCHABLE = ['status', 'category_id', 'account_id', 'entry_id', 'pair_id'];

export function inboxRepo(db: D1Database) {
  return {
    /**
     * The inserts for new items, all REVIEW. With `skipKnown` (an import) an item whose content_hash is already
     * there is passed over; without it (one capture) the same hash or reference is a UNIQUE error, so the caller
     * hears that it was a duplicate.
     */
    insertStatements(ws: string, rows: (NewInboxItem & { id?: string })[], skipKnown = true) {
      return rows.map(r =>
        db
          .prepare(
            `INSERT ${skipKnown ? 'OR IGNORE ' : ''}INTO inbox_items (id, workspace_id, source, kind, status, import_id, content_hash, external_ref, amount, occurred_at, merchant, note, account_id, category_id, suggested_entry_id, raw_text, app, created_at)
            VALUES (?, ?, ?, ?, 'REVIEW', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
          )
          .bind(
            r.id ?? uid(),
            ws,
            r.source,
            r.kind ?? 'TRANSACTION',
            r.import_id,
            r.content_hash,
            r.external_ref ?? null,
            r.amount,
            r.occurred_at,
            r.merchant,
            r.note,
            r.account_id,
            r.category_id,
            r.suggested_entry_id,
            r.raw_text ?? null,
            r.app ?? null,
            r.created_at ?? null,
          ),
      );
    },

    /** Items waiting for review (of one import when given), oldest payment first; `suggested` is `day|merchant` or null. */
    review(ws: string, o: { importId?: string; limit: number }) {
      return all<InboxItem & { suggested: string | null }>(
        db,
        `SELECT ${COLUMNS}, ${SUGGESTED} FROM inbox_items i
        WHERE i.workspace_id = ? AND i.status = 'REVIEW' AND (? IS NULL OR i.import_id = ?)
        ORDER BY i.occurred_at, i.rowid LIMIT ?`,
        ws,
        o.importId ?? null,
        o.importId ?? null,
        o.limit,
      );
    },

    /**
     * Cards waiting (the banners of one top-up, one pair id, are one card), the `seq` of the newest one, and `latest`:
     * the highest `seq` there is, anyone's, handled ones included. An undone import deletes its rows and their numbers
     * are given out again: a device that has seen past `latest` goes back to it.
     */
    async count(ws: string) {
      const r = await db
        .prepare(
          `SELECT COUNT(DISTINCT COALESCE(pair_id, id)) AS waiting, COALESCE(MAX(rowid), 0) AS newest,
            (SELECT COALESCE(MAX(rowid), 0) FROM inbox_items) AS latest
          FROM inbox_items WHERE workspace_id = ? AND status = 'REVIEW'`,
        )
        .bind(ws)
        .first<{ waiting: number; newest: number; latest: number }>();
      return r!;
    },

    get(ws: string, id: string) {
      return db
        .prepare(
          `SELECT ${COLUMNS}, ${SUGGESTED} FROM inbox_items i WHERE i.workspace_id = ? AND i.id = ?`,
        )
        .bind(ws, id)
        .first<InboxItem & { suggested: string | null }>();
    },

    /** The UPDATE for an item's status, category or entry, for a caller that batches it with a ledger write. */
    updateStatement(ws: string, id: string, patch: Partial<InboxItem>) {
      return updateStatement(db, 'inbox_items', PATCHABLE, ws, id, patch)!;
    },

    /** The latest imports: how many rows each brought, how many still wait, how many became new entries. */
    imports(ws: string) {
      return all<{ id: string; created_at: string; rows: number; review: number; added: number }>(
        db,
        `SELECT import_id AS id, MIN(created_at) AS created_at, COUNT(*) AS rows,
          SUM(status = 'REVIEW') AS review,
          SUM(status = 'SAVED' AND entry_id IS NOT suggested_entry_id) AS added
        FROM inbox_items WHERE workspace_id = ? AND import_id IS NOT NULL
        GROUP BY import_id ORDER BY created_at DESC LIMIT 5`,
        ws,
      );
    },

    /** The entries an import created (Add, not Link): what undoing it deletes. */
    async addedBy(ws: string, importId: string) {
      const rows = await all<{ entry_id: string }>(
        db,
        `SELECT entry_id FROM inbox_items WHERE workspace_id = ? AND import_id = ? AND status = 'SAVED'
          AND entry_id IS NOT NULL AND entry_id IS NOT suggested_entry_id`,
        ws,
        importId,
      );
      return rows.map(r => r.entry_id);
    },

    removeImportStatement(ws: string, importId: string) {
      return db
        .prepare('DELETE FROM inbox_items WHERE workspace_id = ? AND import_id = ?')
        .bind(ws, importId);
    },

    /** Banners still waiting that arrived at or after `since` (UTC `YYYY-MM-DD HH:MM:SS`), newest first. */
    recentBanners(ws: string, since: string) {
      return all<WaitingBanner>(
        db,
        `SELECT ${BANNER_COLUMNS} FROM inbox_items
        WHERE workspace_id = ? AND app IS NOT NULL AND status = 'REVIEW' AND created_at >= ?
        ORDER BY created_at DESC, rowid DESC`,
        ws,
        since,
      );
    },

    /** The waiting banners of one top-up (the top-up's own item is the pair id). */
    pairOf(ws: string, pairId: string) {
      return all<WaitingBanner>(
        db,
        `SELECT ${BANNER_COLUMNS} FROM inbox_items
        WHERE workspace_id = ? AND status = 'REVIEW' AND pair_id = ? ORDER BY rowid`,
        ws,
        pairId,
      );
    },

    /** "No, 2 payments": the banners of a top-up go back to being cards of their own. */
    unpairStatement(ws: string, pairId: string) {
      return db
        .prepare('UPDATE inbox_items SET pair_id = NULL WHERE workspace_id = ? AND pair_id = ?')
        .bind(ws, pairId);
    },

    /**
     * Live account lines between two days: what an incoming payment is compared with to spot a duplicate. Money a
     * project's payout brought in is left out: it is compared whole (repos/projects `payouts`), not line by line.
     */
    lines(ws: string, from: string, to: string) {
      return all<{ entry_id: string; account_id: string; amount: number; day: string }>(
        db,
        `SELECT t.group_id AS entry_id, e.account_id, e.amount, substr(t.occurred_at, 1, 10) AS day
        FROM entries e JOIN transactions t ON t.id = e.transaction_id
        WHERE t.workspace_id = ? AND t.deleted_at IS NULL AND t.group_id IS NOT NULL
          AND substr(t.occurred_at, 1, 10) BETWEEN ? AND ?
          AND NOT (e.amount > 0 AND t.group_id IN (
            SELECT j.value FROM project_rounds r JOIN json_each(r.entry_ids) j WHERE r.workspace_id = ?))`,
        ws,
        from,
        to,
        ws,
      );
    },

    /** The latest payment caught from a banner, whatever became of it: the Auto-log page's "Last payment". */
    lastCaught(ws: string) {
      return db
        .prepare(
          `SELECT amount, merchant, note, app, strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS caught_at FROM inbox_items
          WHERE workspace_id = ? AND app IS NOT NULL ORDER BY created_at DESC, rowid DESC LIMIT 1`,
        )
        .bind(ws)
        .first<Pick<InboxItem, 'amount' | 'merchant' | 'note' | 'app'> & { caught_at: string }>();
    },

    /** Keeps a banner that is no payment but names an amount; the same one sent again (its `content_hash`) once. */
    keepMiss(ws: string, m: Omit<BannerMiss, 'id' | 'cleared_at'> & { content_hash: string }) {
      return db
        .prepare(
          `INSERT OR IGNORE INTO banner_misses (id, workspace_id, app, text, content_hash, caught_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(uid(), ws, m.app, m.text, m.content_hash, m.caught_at)
        .run();
    },

    /**
     * The 3-hourly clear, every workspace at once: the Skipped list goes to its History, and what came before `before`
     * is gone for good. Times as `YYYY-MM-DD HH:MM:SS` UTC.
     */
    clearMisses(now: string, before: string) {
      return db.batch([
        db.prepare('UPDATE banner_misses SET cleared_at = ? WHERE cleared_at IS NULL').bind(now),
        db.prepare('DELETE FROM banner_misses WHERE caught_at < ?').bind(before),
      ]);
    },

    /** Skipped banners caught at or after `since`, cleared ones included, newest first. */
    misses(ws: string, since: string) {
      return all<BannerMiss>(
        db,
        `SELECT id, app, text, cleared_at, ${CAUGHT_AT} FROM banner_misses
        WHERE workspace_id = ? AND caught_at >= ? ORDER BY rowid DESC`,
        ws,
        since,
      );
    },

    miss(ws: string, id: string) {
      return db
        .prepare(
          `SELECT id, app, text, cleared_at, ${CAUGHT_AT} FROM banner_misses WHERE workspace_id = ? AND id = ?`,
        )
        .bind(ws, id)
        .first<BannerMiss>();
    },

    removeMissStatement(ws: string, id: string) {
      return db.prepare('DELETE FROM banner_misses WHERE workspace_id = ? AND id = ?').bind(ws, id);
    },

    /** The Auto-log payments list, in the order the apps were added. */
    apps(ws: string) {
      return all<AutoLogApp>(
        db,
        'SELECT app, account_id FROM auto_log_apps WHERE workspace_id = ? ORDER BY rowid',
        ws,
      );
    },

    /** Adds an app, or changes the account of one already there (names match in any capitals). */
    async saveApp(ws: string, a: AutoLogApp) {
      await db
        .prepare(
          `INSERT INTO auto_log_apps (workspace_id, app, account_id) VALUES (?, ?, ?)
          ON CONFLICT (workspace_id, app) DO UPDATE SET account_id = excluded.account_id`,
        )
        .bind(ws, a.app, a.account_id)
        .run();
    },

    async removeApp(ws: string, app: string) {
      await db
        .prepare('DELETE FROM auto_log_apps WHERE workspace_id = ? AND app = ?')
        .bind(ws, app)
        .run();
    },
  };
}
