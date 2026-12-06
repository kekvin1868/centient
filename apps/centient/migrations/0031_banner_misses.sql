-- Catch-notification slice A. Banners no rule could read that still mention an amount (Rp / IDR), kept 7 days so a
-- payment in a sentence Centient doesn't know yet is seen instead of lost. `content_hash` keeps a re-sent one from
-- doubling.
CREATE TABLE banner_misses (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  app          TEXT,
  text         TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  caught_at    TEXT NOT NULL,
  UNIQUE (workspace_id, content_hash)
);
