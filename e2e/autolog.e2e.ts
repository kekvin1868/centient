// End to end: auto-log payments. The person's own list of apps (add, type one, pick its account, remove with Undo), a
// payment from an app they added, Home's tray (new → seen → empty), and where a typed entry that names one goes.
// Notifications are sent the way the phone's Shortcut does.
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.request.patch('/api/workspace', { data: { onboarded: true, cycle_start_day: 1 } });
});
test.afterAll(async () => {
  await page.request.post('/api/workspace/reset');
  await page.close();
});

const button = (name: string) => page.getByRole('button', { name, exact: true });
const inbox = () => page.getByRole('dialog', { name: 'Inbox' });
const send = (text: string) => page.request.post('/api/inbox/banner', { data: { text } });
const settings = async () => {
  await page.goto('/');
  await button('Menu').tap();
  await page.getByRole('option', { name: 'Settings', exact: true }).tap();
};

test('the list of apps is mine: one tap, or typed, each with its account', async () => {
  await settings();
  await button('GoPay').tap();
  await expect(page.getByText('GoPay added. Pick its account')).toBeVisible();
  await page.getByLabel('Account for GoPay').selectOption({ label: 'Dailies' });
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await button('Add an app').tap();
  await page.getByLabel('Another app').fill('gopay');
  await button('Add').tap();
  await expect(page.getByText('gopay is already in your list')).toBeVisible();
  // An app named like an account goes straight to it.
  await page.getByLabel('Another app').fill('Miscs Pay');
  await button('Add').tap();
  await expect(page.getByText('Miscs Pay added, into Miscs')).toBeVisible();

  await page.getByText('Miscs Pay', { exact: true }).tap();
  await button('Remove Miscs Pay').tap();
  await expect(page.getByLabel('Account for Miscs Pay')).toHaveCount(0);
  await button('Undo').tap();
  await expect(page.getByLabel('Account for Miscs Pay').locator('option:checked')).toHaveText(
    'Miscs',
  );
});

test('a payment from it waits in Home’s tray: new, then seen, then added', async () => {
  await send('Pembayaran GoPay Rp25.000 ke KOPI KENANGAN berhasil');
  await send('Pembayaran Rp30.000 ke KFC berhasil'); // from which app? The card asks.
  await page.goto('/');
  await button('Inbox, 2 payments to review, new').tap();
  const kopi = inbox().getByRole('listitem').filter({ hasText: 'KOPI KENANGAN' });
  await expect(kopi).toContainText('New');
  await expect(kopi).toContainText('Dailies');
  const kfc = inbox().getByRole('listitem').filter({ hasText: 'KFC' });
  await expect(kfc.getByRole('button', { name: 'Add KFC' })).toHaveCount(0);
  await kfc.getByLabel('Account for KFC').selectOption({ label: 'Miscs' });
  await kfc.getByRole('button', { name: 'Add KFC' }).tap();
  await expect(kfc).toHaveCount(0);
  await inbox().getByRole('button', { name: 'Close' }).tap();

  // Looked at, not decided: it still waits, but it is no longer new, also after a restart.
  await page.goto('/');
  await button('Inbox, 1 payment to review').tap();
  await expect(kopi).not.toContainText('New');
  await kopi.getByRole('button', { name: 'Add KOPI KENANGAN' }).tap();
  await expect(inbox().getByText('Nothing is waiting.')).toBeVisible();
  await inbox().getByRole('button', { name: 'Close' }).tap();
  await expect(button('Inbox, nothing waiting')).toBeVisible();
});

test('the account picked for an app is also where a typed entry goes, at once', async () => {
  const miscs = async () =>
    (
      (await (await page.request.get('/api/balances')).json()) as {
        accounts: { name: string; balance: number }[];
      }
    ).accounts.find(a => a.name === 'Miscs')!.balance;
  await settings();
  await page.getByLabel('Account for GoPay').selectOption({ label: 'Miscs' });
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const before = await miscs();
  await button('Home').tap();
  const box = page.getByRole('textbox', { name: 'What did you spend or receive?' });
  await box.fill('kopi 25rb gopay');
  await box.press('Enter');
  await expect(page.getByText('Logged', { exact: true })).toBeVisible();
  await expect.poll(miscs).toBe(before - 25_000);
});
