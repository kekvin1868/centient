-- Which account a project's first money came from, so deleting the project can put it back there (owner,
-- 2026-12-24). NULL = already running when it was added: no account paid for it, the delete asks where it goes.
ALTER TABLE projects ADD COLUMN from_id TEXT REFERENCES accounts(id);
-- Projects made before this: the other side of their first transfer ("Into <name>", written by projects.create).
UPDATE projects SET from_id = (
  SELECT src.account_id
  FROM entries dst
  JOIN transactions t ON t.id = dst.transaction_id
  JOIN entries src ON src.transaction_id = t.id AND src.amount < 0
  WHERE dst.account_id = projects.account_id AND dst.amount > 0
    AND t.type = 'TRANSFER' AND t.deleted_at IS NULL AND t.note LIKE 'Into %'
  ORDER BY t.occurred_at LIMIT 1
);
