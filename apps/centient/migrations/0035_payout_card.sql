-- "From a project" on an Inbox card: which card a payout's money came in with. A payout that has its card is never
-- offered again as the one another card looks like (three projects can pay the same share in the same week).
-- NULL = marked PAID by hand, no card yet. A card that goes (its import undone) lets go of the payout by itself, so the
-- same file brought in again finds it as already logged.
ALTER TABLE project_rounds ADD COLUMN inbox_id TEXT REFERENCES inbox_items(id) ON DELETE SET NULL;
