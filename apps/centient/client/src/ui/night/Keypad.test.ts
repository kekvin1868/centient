import { describe, expect, it } from 'vitest';
import { keypadValue, pressKey } from './Keypad';

const type = (...keys: string[]) => keys.reduce((d, k) => pressKey(d, k) ?? d, '');

describe('keypad sums', () => {
  it('works out a sum typed on the keys', () => {
    expect(keypadValue(type('5', '0', '0', '000', '-', '2', '0', '000'))).toBe(480_000);
    expect(keypadValue(type('1', '8', '000', '*', '5'))).toBe(90_000);
  });

  it('refuses a sign with nothing before it; a second sign replaces the first', () => {
    expect(pressKey('', '+')).toBeNull();
    expect(pressKey('(', '-')).toBeNull();
    expect(type('5', '+', '*', '2')).toBe('5*2');
    expect(type('5', '-', '/', '-', '2')).toBe('5-2');
  });

  it('starts each number fresh: no leading zeros after a sign', () => {
    expect(type('5', '+', '000', '7')).toBe('5+7');
  });
});
