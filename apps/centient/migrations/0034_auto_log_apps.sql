-- The apps a person lets Centient catch payments from, in Settings → Auto-log payments: their own list now, not only
-- myBCA and OVO. `app` = MYBCA / OVO (their sentences are known, domain/banner.ts) or the name as typed ("GoPay").
-- account_id = where its payments go; NULL = not picked yet, the Inbox card asks.
CREATE TABLE auto_log_apps (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  app          TEXT NOT NULL COLLATE NOCASE,
  account_id   TEXT REFERENCES accounts(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (workspace_id, app)
);
-- What was picked so far lived on the account itself (accounts.provider, from here on only a word quick add knows it by).
INSERT OR IGNORE INTO auto_log_apps (workspace_id, app, account_id)
SELECT workspace_id, provider, id FROM accounts
WHERE provider IN ('MYBCA', 'OVO') AND archived_at IS NULL AND deleted_at IS NULL;

-- Notifications with a price that are no payment leave the Skipped list every 3 hours (src/cron.ts) and stay in its
-- History until a week after they came. NULL = still in the list.
ALTER TABLE banner_misses ADD COLUMN cleared_at TEXT;
