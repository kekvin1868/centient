-- Projects (slice-earnings, owner 2026-11-27): money put into someone's project that pays a share every round
-- (bagi hasil, rolled over like a deposito ARO). The money sits in an account of its own, kind IOU; its row here
-- makes it a project (the app reads kind PROJECT; `accounts.subtype`'s CHECK allows only DEBIT_CARD, and neither
-- CHECK can change: rebuilding `accounts` is blocked by D1's foreign keys). These tables hold the terms and the
-- rounds; every money move is an ordinary entry.
CREATE TABLE projects (
  account_id   TEXT PRIMARY KEY REFERENCES accounts(id),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  -- Expected share per round in basis points (4% = 400).
  rate_bp      INTEGER NOT NULL CHECK (rate_bp >= 0 AND rate_bp <= 10000),
  round_days   INTEGER NOT NULL CHECK (round_days > 0 AND round_days <= 366),
  -- RECURRING rolls the money into a new round at each payout; FIXED pays it all back after one round.
  mode         TEXT NOT NULL CHECK (mode IN ('RECURRING', 'FIXED')),
  pays_into_id TEXT NOT NULL REFERENCES accounts(id),
  started_on   TEXT NOT NULL,
  closed_on    TEXT
);
CREATE INDEX projects_ws ON projects (workspace_id);

-- One row per round. The open round has paid_on NULL (at most one per project). A HISTORY round was typed in for
-- the record only: no entry, the bank balance already holds its share.
CREATE TABLE project_rounds (
  id             TEXT PRIMARY KEY,
  workspace_id   TEXT NOT NULL REFERENCES workspaces(id),
  project_id     TEXT NOT NULL REFERENCES projects(account_id),
  starts_on      TEXT NOT NULL,
  principal      INTEGER NOT NULL CHECK (principal >= 0),
  expected       INTEGER NOT NULL CHECK (expected >= 0),
  paid_on        TEXT,
  share          INTEGER CHECK (share IS NULL OR share >= 0),
  -- The payout's entries (share income, money back, top up) as a JSON array of entry ids.
  entry_ids      TEXT,
  history        INTEGER NOT NULL DEFAULT 0 CHECK (history IN (0, 1))
);
CREATE INDEX project_rounds_project ON project_rounds (project_id, starts_on);

-- Money asked back during a round, paid out at that round's end (Withdraw). One open ask per round.
CREATE TABLE project_withdrawals (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  round_id     TEXT NOT NULL UNIQUE REFERENCES project_rounds(id),
  amount       INTEGER NOT NULL CHECK (amount > 0),
  requested_on TEXT NOT NULL
);

-- Shares land in the built-in income category "Returns".
INSERT INTO categories (id, workspace_id, name, kind)
SELECT lower(hex(randomblob(16))), w.id, 'Returns', 'INCOME' FROM workspaces w
WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.workspace_id = w.id AND c.name = 'Returns');
