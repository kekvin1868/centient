// Connect iPhone (Settings → Auto-log payments): each person's personal key for their phone's Shortcut. Per person,
// like the app lock: a key names a person, and Centient finds their workspace from it.
import { hashKey, newPhoneKey } from '../../lib/phoneKey';
import type { Repos } from '../../middleware/init';

/** What a new phone needs besides its own key: the shared gate key and the Shortcut's link (null until set up). */
export type PhoneSetup = {
  gate: { id: string; secret: string } | null;
  shortcutLink: string | null;
};

export function createPhoneService({
  userId,
  repos,
  setup,
}: {
  userId: string;
  repos: Repos;
  setup: PhoneSetup;
}) {
  return {
    /** Whether this person has a phone connected, since when, and when it last sent anything (promos included). */
    async status() {
      const key = await repos.phone.get(userId);
      return {
        connected: key !== null,
        connectedAt: key?.created_at ?? null,
        heardAt: key?.heard_at ?? null,
      };
    },

    /**
     * A new personal key, shown this once (only its hash is kept), with the gate key and the Shortcut's link. The
     * key the person had before stops working.
     */
    async connect() {
      const key = newPhoneKey();
      await repos.phone.replace(userId, await hashKey(key));
      return { key, ...setup };
    },

    async disconnect() {
      await repos.phone.remove(userId);
    },
  };
}
