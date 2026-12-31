// Deleting: what migration 0036 cleans up after accounts deleted before it.
import { describe, expect, it } from 'vitest';
import { migrationsSql, testD1 } from './d1shim';
import { world } from './world';

const NOW = Date.parse('2026-11-13T03:00:00Z');

describe('what a deleted account left behind', () => {
  it('migration 0036 cleans up after accounts deleted before', async () => {
    const [before, after] = migrationsSql().split(
      '-- Deleting an account now takes everything that hangs on it',
    );
    const w = world({ db: testD1(before), now: () => NOW });
    const run = (sql: string) => w.db.prepare(sql).run();
    const get = (sql: string) => w.db.prepare(sql).first();
    for (const sql of [
      "INSERT INTO workspaces (id, name) VALUES ('w', 'W')",
      "INSERT INTO accounts (id, workspace_id, name, kind, deleted_at) VALUES ('gone', 'w', 'G', 'BANK', '2026-11-01'), ('here', 'w', 'H', 'BANK', NULL), ('proj', 'w', 'P', 'IOU', '2026-11-01')",
      "INSERT INTO projects (account_id, workspace_id, rate_bp, round_days, mode, pays_into_id, started_on) VALUES ('proj', 'w', 500, 14, 'FIXED', 'here', '2026-10-01')",
      "INSERT INTO envelopes (id, workspace_id, account_id, name) VALUES ('eg', 'w', 'gone', 'Main'), ('eh', 'w', 'here', 'Main'), ('ep', 'w', 'proj', 'Main')",
      "INSERT INTO budgets (id, workspace_id, envelope_id) VALUES ('bg', 'w', 'eg'), ('bh', 'w', 'eh')",
      "INSERT INTO auto_log_apps (workspace_id, app, account_id) VALUES ('w', 'myBCA', 'gone'), ('w', 'OVO', 'here')",
      "INSERT INTO inbox_items (id, workspace_id, source, status, account_id, pair_id) VALUES ('i1', 'w', 'TEXT', 'DISMISSED', 'gone', 'i2'), ('i2', 'w', 'TEXT', 'REVIEW', 'here', 'i2'), ('i3', 'w', 'TEXT', 'REVIEW', 'here', 'i3')",
      "INSERT INTO entry_groups (id, workspace_id, deleted_at) VALUES ('dead', 'w', '2026-11-01'), ('bill', 'w', NULL)",
      `INSERT INTO entry_groups (id, workspace_id, command) VALUES
        ('both', 'w', '{"type":"TRANSFER","bills":[{"entryId":"dead","amount":1},{"entryId":"bill","amount":2}]}'),
        ('one', 'w', '{"type":"TRANSFER","bills":[{"entryId":"dead","amount":1}]}'),
        ('fine', 'w', '{"type":"TRANSFER","bills":[{"entryId":"bill","amount":2}]}'),
        ('none', 'w', '{"type":"EXPENSE"}')`,
    ])
      await run(sql);
    for (const sql of after.slice(after.indexOf('\n')).split(/;\n/)) if (sql.trim()) await run(sql);
    const list = (sql: string) => get(sql).then(r => Object.values(r as object)[0]);
    expect(await list('SELECT group_concat(id) FROM budgets WHERE deleted_at IS NULL')).toBe('bh');
    expect(await list('SELECT group_concat(id) FROM envelopes WHERE deleted_at IS NULL')).toBe(
      'eh,ep',
    );
    expect(await list('SELECT group_concat(app) FROM auto_log_apps WHERE account_id IS NULL')).toBe(
      'myBCA',
    );
    expect(await list('SELECT group_concat(id) FROM inbox_items WHERE pair_id IS NOT NULL')).toBe(
      'i3',
    );
    const { results } = await w.db
      .prepare('SELECT id, version, command FROM entry_groups WHERE command IS NOT NULL')
      .all<{ id: string; version: number; command: string }>();
    expect(results.map(r => [r.id, r.version, JSON.parse(r.command)])).toEqual([
      ['both', 2, { type: 'TRANSFER', bills: [{ entryId: 'bill', amount: 2 }] }],
      ['one', 2, { type: 'TRANSFER' }],
      ['fine', 1, { type: 'TRANSFER', bills: [{ entryId: 'bill', amount: 2 }] }],
      ['none', 1, { type: 'EXPENSE' }],
    ]);
  });
});
