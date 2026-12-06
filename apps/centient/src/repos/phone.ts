// Personal phone keys: one per person, kept as a SHA-256 (lib/phoneKey.ts).

/** Times are ISO, UTC. */
export type PhoneKey = { created_at: string; heard_at: string | null };

export function phoneRepo(db: D1Database) {
  return {
    /**
     * The email of the person whose key this is, noting that their phone was heard just now; null for a key that
     * isn't (or is no longer) anyone's.
     */
    async answer(keyHash: string) {
      const row = await db
        .prepare(
          `UPDATE phone_keys SET heard_at = datetime('now') WHERE key_hash = ? RETURNING user_id`,
        )
        .bind(keyHash)
        .first<{ user_id: string }>();
      if (!row) return null;
      const user = await db
        .prepare('SELECT email FROM users WHERE id = ?')
        .bind(row.user_id)
        .first<{ email: string }>();
      return user?.email ?? null;
    },

    get(userId: string) {
      return db
        .prepare(
          `SELECT strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS created_at,
          strftime('%Y-%m-%dT%H:%M:%SZ', heard_at) AS heard_at FROM phone_keys WHERE user_id = ?`,
        )
        .bind(userId)
        .first<PhoneKey>();
    },

    /** Gives the person this key; the one they had stops working (connecting again, a new or lost phone). */
    async replace(userId: string, keyHash: string) {
      await db
        .prepare(
          `INSERT INTO phone_keys (user_id, key_hash) VALUES (?, ?)
          ON CONFLICT (user_id) DO UPDATE SET key_hash = excluded.key_hash, created_at = datetime('now'), heard_at = NULL`,
        )
        .bind(userId, keyHash)
        .run();
    },

    async remove(userId: string) {
      await db.prepare('DELETE FROM phone_keys WHERE user_id = ?').bind(userId).run();
    },
  };
}
