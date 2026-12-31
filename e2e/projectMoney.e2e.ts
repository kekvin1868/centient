// End to end: money in from a project. A transfer in the Inbox is the payout of three projects (the shares have to add
// up; late money keeps the project's dates), or of one (the PAID dialog, filled in); a payout already marked PAID by
// hand is recognised when its card arrives; the Received form asks the same question. Skips the first run through the
// API and resets at the end. The server's clock is real, so dates are relative to today.
import { expect, test, type Page } from '@playwright/test';
import { sent } from './sent';
import { showsWholeSums } from './whole';

test.describe.configure({ mode: 'serial' });

let page: Page;
let main: string;
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10);
/** "24 Nov", as the app writes a day. */
const day = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
const sheet = (name: string | RegExp) => page.getByRole('dialog', { name });
const post = async (path: string, data: unknown) => {
  const r = await page.request.post(`/api${path}`, { data });
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
};
const get = async (path: string) => (await page.request.get(`/api${path}`)).json();
const balance = async () => {
  await sent(page);
  const { accounts } = (await get('/balances')) as {
    accounts: { name: string; balance: number }[];
  };
  return accounts.find(a => a.name === 'Main Account')!.balance;
};
const project = async (name: string) =>
  (
    (await get('/projects')) as {
      items: { name: string; earned: number; current: { startsOn: string; dueOn: string } }[];
    }
  ).items.find(p => p.name === name)!;
const arrive = (amount: number, note: string, date = daysAgo(1)) =>
  post('/inbox/import', {
    rows: [{ accountId: main, date, amount, currency: 'IDR', note }],
  });
const openInbox = async () => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Inbox/ }).tap();
  return sheet('Inbox');
};

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.request.patch('/api/workspace', { data: { onboarded: true } });
  const { accounts } = (await get('/catalog')) as { accounts: { id: string; name: string }[] };
  main = accounts.find(a => a.name === 'Main Account')!.id;
  await post(`/accounts/${main}/balance`, { actual: 1_000_000 });
  // Shares of 200.000 (due yesterday), 150.000 (due in 3 days) and 250.000 (3 days late yesterday).
  for (const [name, amount, ratePct, started] of [
    ['Lele', 5_000_000, 4, 15],
    ['Kopi', 3_000_000, 5, 11],
    ['Sewa', 5_000_000, 5, 18],
  ] as const)
    await post('/projects', {
      name,
      amount,
      ratePct,
      fromAccountId: null,
      roundDays: 14,
      mode: 'RECURRING',
      paysIntoId: main,
      startedOn: daysAgo(started),
    });
});
test.afterAll(async () => {
  await page.request.post('/api/workspace/reset');
  await page.close();
});

test('one transfer for three projects: PAID waits until the shares add up', async () => {
  await arrive(640_000, 'From BUDI');
  const inbox = await openInbox();
  await expect(inbox.getByText(/^Add all/)).toHaveCount(0);
  await inbox.getByRole('button', { name: 'From BUDI is from a project' }).tap();

  const pick = sheet('From which project?');
  await expect(pick.getByText('+Rp640.000')).toBeVisible();
  await expect(pick.getByRole('button', { name: 'Tick a project' })).toBeDisabled();
  const rows = pick.getByRole('checkbox');
  await expect(rows).toHaveText([/Sewa.*3 days late/, /Lele.*On time/, /Kopi.*4 days early/]);
  await rows.nth(0).tap();
  await rows.nth(1).tap();
  await expect(pick.getByText('2 ticked, should pay')).toBeVisible();
  await pick.getByRole('button', { name: 'Next' }).tap();

  // Typed shares survive going back for the third.
  let paid = sheet('Paid · 2 projects');
  await showsWholeSums(paid.getByRole('textbox', { name: 'Share from Sewa' }));
  await paid.getByRole('textbox', { name: 'Share from Sewa' }).fill('260000');
  await paid.getByRole('button', { name: 'Change projects' }).tap();
  await rows.nth(2).tap();
  await pick.getByRole('button', { name: 'Next' }).tap();
  paid = sheet('Paid · 3 projects');
  await expect(paid.getByRole('textbox', { name: 'Share from Sewa' })).toHaveValue('260.000');
  await expect(paid.getByText('30.000 left', { exact: true })).toBeVisible();
  await expect(paid.getByRole('button', { name: 'PAID', exact: true })).toBeDisabled();
  await paid.getByRole('textbox', { name: 'Share from Kopi' }).fill('200000');
  await expect(paid.getByText('20.000 over', { exact: true })).toBeVisible();
  await paid.getByRole('button', { name: 'Take the 20.000 too much off Kopi' }).tap();
  await expect(paid.getByText('Adds up ✓')).toBeVisible();

  // Late money: the next round starts on the due day; early: the day it came.
  await expect(
    paid.getByRole('button', { name: `Next ${day(daysAgo(4))} → ${day(daysAgo(-10))}` }),
  ).toBeVisible();
  await paid
    .getByRole('button', { name: `Next ${day(daysAgo(1))}` })
    .last()
    .tap();
  await paid.getByRole('radio', { name: '+1jt' }).tap();
  await expect(paid.getByText('Top up 1.000.000')).toBeVisible();
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(paid).toBeHidden();
  await expect(inbox.getByText('Nothing is waiting.')).toBeVisible();

  expect(await balance()).toBe(1_000_000 + 640_000 - 1_000_000);
  expect(await project('Sewa')).toMatchObject({
    earned: 260_000,
    current: { startsOn: daysAgo(4), dueOn: daysAgo(-10) },
  });
  expect((await project('Kopi')).current.startsOn).toBe(daysAgo(1));
});

test('one project: the PAID dialog, filled in with what arrived', async () => {
  await arrive(210_000, 'From ANI', today);
  const inbox = await openInbox();
  await inbox.getByRole('button', { name: 'From ANI is from a project' }).tap();
  const pick = sheet('From which project?');
  await pick.getByRole('checkbox', { name: /Lele/ }).tap();
  await pick.getByRole('button', { name: 'Next' }).tap();
  const paid = sheet('Paid early · Lele · Round 2');
  const share = paid.getByRole('textbox', { name: 'Share received' });
  await expect(share).toHaveValue('210.000');
  await share.fill('200000');
  await expect(paid.getByText('10.000 left', { exact: true })).toBeVisible();
  await share.fill('210000');
  await expect(paid.getByText('10.000 left', { exact: true })).toHaveCount(0);
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(inbox.getByText('Nothing is waiting.')).toBeVisible();
  expect(await balance()).toBe(850_000);
  expect((await project('Lele')).current.startsOn).toBe(today);
});

test('typed by hand: Received asks where it is from; its card later is the same one', async () => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  const form = sheet('New entry');
  await expect(form.getByRole('radio', { name: 'From a project' })).toHaveCount(0);
  await form.getByRole('radio', { name: 'Received' }).tap();
  await expect(form.getByRole('radio', { name: 'Normal income' })).toBeChecked();
  await form.getByRole('radio', { name: 'From a project' }).tap();
  for (const name of [/Lele/, /Sewa/]) await form.getByRole('checkbox', { name }).tap();
  await form.getByRole('button', { name: 'Next' }).tap();
  const paid = sheet('Paid · 2 projects');
  // No amount typed: what the shares come to together. Lele started today, so it is paid on its first day.
  await expect(paid.getByText('Rp450.000')).toBeVisible();
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(paid).toBeHidden();
  await expect(form).toBeHidden();
  await expect.poll(balance).toBe(1_300_000);

  await arrive(450_000, 'From CACA', today);
  const inbox = await openInbox();
  await expect(inbox.getByText(/Looks like the payout of Lele and Sewa today,/i)).toBeVisible();
  await inbox.getByRole('button', { name: 'From CACA is the entry already logged' }).tap();
  await expect(inbox.getByText('Nothing is waiting.')).toBeVisible();
  expect(await balance()).toBe(1_300_000);
});

test('the math keys leave the amount open for the next number', async () => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).tap();
  await page.getByRole('button', { name: /^Kopi/ }).tap();
  await page.getByRole('button', { name: /^PAID/ }).tap();
  const paid = sheet(/^Paid/);
  const share = paid.getByRole('textbox', { name: 'Share received' });
  await share.tap();
  const typed = await share.inputValue();
  await share.evaluate((el: HTMLInputElement) => el.setSelectionRange(99, 99));
  const plus = paid.getByRole('button', { name: '+', exact: true });
  // An iPhone sends this after the press was already stopped; left alone it moves the focus out of the field.
  expect(
    await plus.evaluate(el =>
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })),
    ),
  ).toBe(false);
  await plus.tap();
  await page.keyboard.type('5000');
  await expect(share).toHaveValue(`${typed}+5000`);
  await paid.getByRole('button', { name: 'Close' }).tap();
});

test('a long sum shows whole in the PAID dialog, a new project and a new entry', async () => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).tap();
  await page.getByRole('button', { name: /New project/ }).tap();
  const form = sheet('New project');
  await form.getByRole('button', { name: /ALREADY RUNNING/ }).tap();
  await showsWholeSums(form.getByRole('textbox', { name: 'Money in it now' }));
  await form.getByRole('button', { name: 'Close' }).tap();
  await page.getByRole('button', { name: /^Kopi/ }).tap();
  await page.getByRole('button', { name: /^PAID/ }).tap();
  await showsWholeSums(sheet(/^Paid/).getByRole('textbox', { name: 'Share received' }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  await showsWholeSums(sheet('New entry').getByRole('textbox', { name: 'Amount' }));
});

test('the Inbox shows no old card while it checks for changes; without an answer it does', async () => {
  await arrive(250_000, 'From FAJAR', today);
  const inbox = await openInbox();
  const normal = inbox.getByRole('button', { name: 'Add From FAJAR as normal income' });
  const same = inbox.getByRole('button', { name: 'From FAJAR is the entry already logged' });
  const loading = inbox.getByText('Loading…');
  const reopen = async () => {
    await page.getByRole('button', { name: /^Inbox/ }).tap();
    await expect(inbox).toBeVisible();
  };
  const close = async () => {
    await inbox.getByRole('button', { name: 'Close' }).tap();
    await expect(inbox).toBeHidden();
  };
  await expect(normal).toBeVisible();
  await expect(same).toHaveCount(0);
  await close();

  // PAID by hand: the card just seen is now "Same one".
  await page.getByRole('button', { name: 'Projects', exact: true }).tap();
  await page.getByRole('button', { name: /^Sewa/ }).tap();
  await page.getByRole('button', { name: /^PAID/ }).tap();
  await sheet(/^Paid/).getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(sheet(/^Paid/)).toBeHidden();
  await sent(page);
  await page.getByRole('button', { name: 'Home', exact: true }).tap();

  await page.context().setOffline(true);
  await reopen();
  await expect(normal).toBeVisible();
  await close();

  // A signal so weak that no answer comes: the old card is back after a few seconds.
  await page.route('**/api/inbox', () => {});
  await page.context().setOffline(false);
  await reopen();
  await expect(loading).toBeVisible();
  await expect(normal).toHaveCount(0);
  await expect(normal).toBeVisible({ timeout: 6000 });
  await expect(loading).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto('/'); // drops the request nothing answered

  await page.route('**/api/inbox', async route => {
    await new Promise(r => setTimeout(r, 1500));
    await route.continue();
  });
  await reopen();
  await expect(loading).toBeVisible();
  await expect(normal).toHaveCount(0);
  await expect(same).toBeVisible();
  await expect(loading).toHaveCount(0);
  await close();
  // Just checked: there at once.
  await reopen();
  await expect(same).toBeVisible({ timeout: 1000 });
  await same.tap();
  await expect(inbox.getByText('Nothing is waiting.')).toBeVisible();
  await page.unrouteAll({ behavior: 'wait' });
});

test('an account a project uses is not deleted but hidden, and PAID then goes somewhere you can see', async () => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  await page.getByRole('option', { name: 'Accounts & pockets', exact: true }).tap();
  await page
    .getByRole('button', { name: /^Main Account/ })
    .first()
    .tap();
  await sheet('Main Account').getByRole('button', { name: 'Delete account' }).tap();
  await page.getByRole('dialog', { name: /^Delete Main Account and its/ }).waitFor();
  await page.getByRole('button', { name: 'Delete account' }).last().tap();
  const refused = sheet(
    'Lele, Kopi and Sewa use Main Account. Hide Main Account instead, or delete the projects first.',
  );
  await expect(refused).toBeVisible();
  expect(await balance()).toBe(1_550_000);
  await refused.getByRole('button', { name: 'Hide Main Account' }).tap();
  await expect(page.getByText('Hidden. Show it again in Settings.')).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).tap();
  await page.getByRole('button', { name: /^Kopi/ }).tap();
  await page.getByRole('button', { name: 'PAID EARLY', exact: true }).tap();
  const into = sheet(/^Paid early/).getByRole('combobox', { name: 'Into' });
  await expect(into).not.toHaveValue(main);
  await expect(into).not.toHaveValue('');
  // The project's page and Home's payouts name the same account PAID does.
  const instead = (await into.locator('option:checked').textContent())!;
  await sheet(/^Paid early/)
    .getByRole('button', { name: 'Close' })
    .tap();
  await expect(
    page.getByText(`Pays into ${instead} while Main Account is hidden. Top up inside PAID.`),
  ).toBeVisible();
  // Its terms still name the hidden account, and saving something else leaves it.
  await page.getByRole('button', { name: /^Edit terms/ }).tap();
  const edit = sheet('Edit project');
  await expect(edit.getByRole('combobox', { name: 'Pays into' })).toHaveValue(main);
  await expect(edit.getByText('Main Account (hidden)').first()).toBeVisible();
  await edit.getByRole('radio', { name: '3%' }).tap();
  await edit.getByRole('button', { name: 'SAVE' }).tap();
  await expect(edit).toBeHidden();
  await expect(page.getByText(`Pays into ${instead} while Main Account is hidden.`)).toBeVisible();
  await page.getByRole('button', { name: 'Home', exact: true }).tap();
  await page.getByRole('button', { name: /^Showing .*\. Change account$/ }).tap();
  const one = sheet('Pick an account').getByRole('button', { name: new RegExp(`^${instead}`) });
  await one.focus();
  await one.press('Enter');
  await expect(page.getByRole('button', { name: /^Payouts/ })).toContainText('From 3 projects');
  await page.request.patch(`/api/accounts/${main}`, { data: { archived: false } });
});

test('dollars typed by hand ask it too, before an amount is in', async () => {
  const { id } = await post('/accounts', { name: 'Dollars', kind: 'BANK', currency: 'USD' });
  await post('/projects', {
    name: 'Tuna',
    amount: 50_000,
    ratePct: 4,
    fromAccountId: null,
    roundDays: 14,
    mode: 'RECURRING',
    paysIntoId: id,
    startedOn: daysAgo(10),
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  const form = sheet('New entry');
  await form.getByRole('radio', { name: 'Received' }).tap();
  await form.getByRole('combobox', { name: 'Into' }).selectOption(id);
  await form.getByRole('radio', { name: 'From a project' }).tap();
  await form.getByRole('checkbox', { name: /Tuna/ }).tap();
  await form.getByRole('button', { name: 'Next' }).tap();
  const paid = sheet(/Tuna/);
  await expect(paid.getByRole('combobox', { name: 'Into' })).toHaveValue(id);
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(paid).toBeHidden();
  await sent(page);
  expect((await project('Tuna')).earned).toBe(2_000);
});

test('a card for an account hidden since then is paid into one you can see', async () => {
  const { id } = await post('/accounts', { name: 'Spare', kind: 'BANK' });
  await post('/inbox/import', {
    rows: [{ accountId: id, date: today, amount: 200_000, currency: 'IDR', note: 'From GITA' }],
  });
  await page.request.patch(`/api/accounts/${id}`, { data: { archived: true } });
  const inbox = await openInbox();
  await inbox.getByRole('button', { name: 'From GITA is from a project' }).tap();
  const pick = sheet('From which project?');
  await pick.getByRole('checkbox', { name: /Lele/ }).tap();
  await pick.getByRole('button', { name: 'Next' }).tap();
  const paid = sheet(/^Paid/);
  await expect(paid.getByRole('combobox', { name: 'Into' })).toHaveValue(main);
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(inbox.getByText('Nothing is waiting.')).toBeVisible();
});

test('nothing runs: no question, on the card or in the form', async () => {
  const { items } = (await get('/projects')) as { items: { id: string }[] };
  for (const { id } of items)
    await page.request.delete(`/api/projects/${id}`, { data: { toAccountId: null } });
  await arrive(75_000, 'From DEDI', today);
  const inbox = await openInbox();
  await expect(inbox.getByRole('button', { name: 'Add From DEDI', exact: true })).toBeVisible();
  await expect(inbox.getByRole('button', { name: /is from a project/ })).toHaveCount(0);
  await inbox.getByRole('button', { name: 'Close' }).tap();
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  await sheet('New entry').getByRole('radio', { name: 'Received' }).tap();
  await expect(sheet('New entry').getByText('THANK YOU')).toBeVisible();
  await expect(sheet('New entry').getByRole('radio', { name: 'From a project' })).toHaveCount(0);
});
