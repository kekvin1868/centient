import { expect, type Locator } from '@playwright/test';

/** Puts long sums in an amount field, as the math keys do, and expects to see all of each: no digit slides out of view. */
export async function showsWholeSums(field: Locator) {
  for (const sum of ['1.250.000+750.000', '25.000.000+2.500.000×3']) {
    await field.evaluate((el: HTMLInputElement, text) => {
      el.setRangeText(text, 0, el.value.length, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, sum);
    await expect(field).toHaveValue(sum);
    await expect.poll(() => field.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  }
}
