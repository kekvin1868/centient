-- Deleting an account now takes everything that hangs on it (repos/accounts `remove`). This does the same for accounts
-- deleted before, whose leftovers were still live. A project keeps its pocket: its entries stay as history.
UPDATE budgets SET deleted_at = datetime('now')
WHERE deleted_at IS NULL AND envelope_id IN (
  SELECT e.id FROM envelopes e JOIN accounts a ON a.id = e.account_id WHERE a.deleted_at IS NOT NULL
);
UPDATE envelopes SET deleted_at = (SELECT a.deleted_at FROM accounts a WHERE a.id = envelopes.account_id)
WHERE deleted_at IS NULL
  AND account_id IN (SELECT id FROM accounts WHERE deleted_at IS NOT NULL)
  AND account_id NOT IN (SELECT account_id FROM projects);
UPDATE auto_log_apps SET account_id = NULL WHERE account_id IN (SELECT id FROM accounts WHERE deleted_at IS NOT NULL);
UPDATE inbox_items SET pair_id = NULL WHERE pair_id IN (
  SELECT i.pair_id FROM inbox_items i JOIN accounts a ON a.id = i.account_id WHERE a.deleted_at IS NOT NULL
);
-- A Paid back's links to bills that are gone (repos/entries `unlinkBills`): with one, the Paid back can't be edited.
UPDATE entry_groups SET version = version + 1, command = CASE
  WHEN EXISTS (
    SELECT 1 FROM json_each(command, '$.bills') b
    WHERE json_extract(b.value, '$.entryId') IN (SELECT id FROM entry_groups WHERE deleted_at IS NULL)
  ) THEN json_set(command, '$.bills', (
    SELECT json_group_array(json(b.value)) FROM json_each(command, '$.bills') b
    WHERE json_extract(b.value, '$.entryId') IN (SELECT id FROM entry_groups WHERE deleted_at IS NULL)
  ))
  ELSE json_remove(command, '$.bills') END
WHERE deleted_at IS NULL AND EXISTS (
  SELECT 1 FROM json_each(command, '$.bills') b
  WHERE json_extract(b.value, '$.entryId') NOT IN (SELECT id FROM entry_groups WHERE deleted_at IS NULL)
);

-- Made in 0001 and 0015 for plans that went another way. No version of the app ever wrote to them.
-- (`budget_alerts` stays: budget alerts are on the roadmap.)
ALTER TABLE inbox_items DROP COLUMN statement_import_id;
ALTER TABLE inbox_items DROP COLUMN envelope_id;
ALTER TABLE inbox_items DROP COLUMN blob_key;
ALTER TABLE inbox_items DROP COLUMN error;
ALTER TABLE workspace_members DROP COLUMN last_seen_at;
DROP TABLE statement_imports;
DROP TABLE envelope_categories;
