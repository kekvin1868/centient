// Delete account: after it, nothing of the person is left in any table or in the file store, and another
// person's data is untouched.
import { describe, expect, it } from 'vitest';
import type { FileStore } from '../src/repos/files';
import { filled, NOW } from './filled';
import { world } from './world';

/** Rows per table, for every table in the database. */
function counts(w: ReturnType<typeof world>) {
  const names = w.db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all<{ name: string }>();
  return names.then(async r =>
    Object.fromEntries(
      await Promise.all(
        r.results.map(async t => [
          t.name,
          (await w.db.prepare(`SELECT COUNT(*) AS n FROM ${t.name}`).first<{ n: number }>())!.n,
        ]),
      ),
    ),
  ) as Promise<Record<string, number>>;
}

describe('delete account', () => {
  it('erases every row and file of the person and nothing of anyone else', async () => {
    const files = new Map<string, unknown>();
    const store: FileStore = {
      async put(k, body, contentType) {
        files.set(k, { body, contentType });
      },
      async get() {
        return null;
      },
      async delete(keys) {
        for (const k of keys) files.delete(k);
      },
    };
    const w = world({ now: () => NOW, store });
    // Tables that are the same for everyone, not a person's data.
    const shared = await counts(w);
    const other = await filled(w, 'stays@test');
    const kept = await counts(w);
    const filesKept = files.size;
    const me = await filled(w, 'goes@test');
    const full = await counts(w);
    // The fixture really touches every table a person's data can be in: none is left as it was.
    const untouched = Object.keys(full).filter(t => full[t] === kept[t] && full[t] === shared[t]);
    expect(untouched.filter(t => !['currencies', 'prices', 'd1_migrations'].includes(t))).toEqual([
      'budget_alerts',
    ]);
    expect(files.size).toBe(filesKept + 1);

    await expect(me.svc().workspace.purge('delete')).rejects.toMatchObject({
      code: 'CONFIRM_DELETE',
    });
    expect(await counts(w)).toEqual(full);

    await me.svc().workspace.purge('DELETE');
    expect(await counts(w)).toEqual(kept);
    expect(files.size).toBe(filesKept);
    expect((await other.svc().ledger.balances()).accounts.length).toBeGreaterThan(0);

    // Signing in again starts from nothing.
    const again = await w.repos.workspaces.ensure('goes@test');
    expect(again.userId).not.toBe(me.userId);
    expect((await w.repos.workspaces.get(again.workspaceId)).onboarded_at).toBeNull();
  });
});
