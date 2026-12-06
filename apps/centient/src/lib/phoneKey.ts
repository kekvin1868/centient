// The personal key a person's iPhone Shortcut sends with every payment banner (header `X-Centient-Key`). It is shown
// once when made; only its SHA-256 is kept, so a copy of the database can't be used to send in someone's name.

export const KEY_HEADER = 'X-Centient-Key';

/** A new personal key: 32 random bytes, base64url, with a `ck_` prefix so it is recognisable when pasted. */
export function newPhoneKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `ck_${btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')}`;
}

/** The SHA-256 of a key, as hex: what is stored and looked up. */
export async function hashKey(key: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key.trim()));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
