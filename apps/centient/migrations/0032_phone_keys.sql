-- Catch-notification slice A. The personal key each person's iPhone Shortcut sends (one per person; connecting
-- again replaces it). Only its SHA-256 is kept; `heard_at` = the last time that phone sent anything.
CREATE TABLE phone_keys (
  user_id    TEXT PRIMARY KEY REFERENCES users(id),
  key_hash   TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  heard_at   TEXT
);
