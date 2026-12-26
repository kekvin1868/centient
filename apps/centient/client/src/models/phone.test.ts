import { describe, expect, it } from 'vitest';
import { accountFor, appName } from './inbox';
import { agoText, nextClear, setupCode } from './phone';

describe('auto-log page words', () => {
  const now = Date.parse('2026-12-07T05:00:00Z'); // 12:00 in Jakarta
  it('says how long ago, then the day and Jakarta time', () => {
    expect(agoText('2026-12-07T04:59:40Z', now, '2026-12-07')).toBe('just now');
    expect(agoText('2026-12-07T04:55:00Z', now, '2026-12-07')).toBe('5 min ago');
    expect(agoText('2026-12-07T02:00:00Z', now, '2026-12-07')).toBe('3 h ago');
    expect(agoText('2026-12-06T02:01:00Z', now, '2026-12-07')).toBe('Yesterday 09:01');
    // 23:30 UTC on the 5th is already the 6th in Jakarta.
    expect(agoText('2026-12-05T23:30:00Z', now, '2026-12-07')).toBe('Yesterday 06:30');
  });

  it('says when the Skipped list is cleared next: every 3 hours, on the UTC hour', () => {
    expect(nextClear(now)).toBe('13:00');
    expect(nextClear(Date.parse('2026-12-07T06:00:00Z'))).toBe('16:00'); // on the dot: the one after
  });

  it('guesses where an app pays from by its name', () => {
    const accounts = [{ name: 'Dailies' }, { name: 'BCA' }, { name: 'GoPay wallet' }];
    expect(accountFor('GoPay', accounts)?.name).toBe('GoPay wallet');
    expect(accountFor('myBCA', accounts)?.name).toBe('BCA');
    expect(accountFor('OVO', accounts)).toBeUndefined();
    expect([appName('MYBCA'), appName('GoPay'), appName('')]).toEqual(['myBCA', 'GoPay', 'Phone']);
  });

  it('joins the gate and the key into one setup code the Shortcut splits', () => {
    expect(setupCode({ gate: { id: 'abc.access', secret: 'cfast_xyz' }, key: 'k1' })).toBe(
      'abc.access|cfast_xyz|k1',
    );
    // Development has no gate: the places stay, so the Shortcut's item 3 is still the key.
    expect(setupCode({ gate: null, key: 'k1' })).toBe('-|-|k1');
  });
});
