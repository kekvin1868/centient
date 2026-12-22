import { describe, expect, it } from 'vitest';
import { pushBlocker } from './push';

describe('why reminders cannot be turned on', () => {
  const ok = { canPush: true, hasWorker: true };
  it('names the first thing in the way', () => {
    expect(pushBlocker(ok)).toBeNull();
    expect(pushBlocker({ canPush: false, hasWorker: false })).toMatch(/Home Screen/);
    expect(pushBlocker({ ...ok, hasWorker: false })).toMatch(/development build/);
  });
});
