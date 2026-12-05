-- Payments caught from an app's notification (catch-notification slice 0). `app` = the app that posted it
-- (MYBCA, OVO); its sentence is kept in raw_text. `pair_id` ties the banners of one top-up (bank out, e-wallet in,
-- fee) to the top-up's own item, so the Inbox shows them as one move. Nothing else changes: banners use source TEXT.
ALTER TABLE inbox_items ADD COLUMN app TEXT;
ALTER TABLE inbox_items ADD COLUMN pair_id TEXT;
CREATE INDEX inbox_banner ON inbox_items(workspace_id, created_at) WHERE app IS NOT NULL;
