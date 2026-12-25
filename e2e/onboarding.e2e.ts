// End to end: the first run. Title screen, date card, then the night menu: rename, change a type, set a
// balance with the keypad, add a pocket with its own amount, move money between pockets, add a running project, drop
// an account, undo, confirm. Checks what reached the server and moves money in Money, then resets the workspace so the
// next spec starts from a fresh first run.
import { expect, test, type Page } from '@playwright/test';
import { sent } from './sent';

test.describe.configure({ mode: 'serial' });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.goto('/');
});
test.afterAll(async () => {
  await page.request.post('/api/workspace/reset');
  await page.close();
});

type Acc = { id: string; name: string; kind: string };
const catalog = async () =>
  (await (await page.request.get('/api/catalog')).json()) as {
    accounts: (Acc & { archived_at: string | null })[];
  };
const balances = async () =>
  (await (await page.request.get('/api/balances')).json()) as {
    accounts: { name: string; balance: number }[];
    envelopes: { name: string; balance: number }[];
  };
const menu = () => page.getByRole('listbox', { name: 'Accounts' });

test('title, date card, then straight into the menu', async () => {
  await page.getByRole('button', { name: 'CLICK TO START' }).tap();
  // Under reduced motion (the e2e setting) the date card types out at once and passes in a blink.
  await expect(page.getByRole('heading', { name: 'ACCOUNTS' })).toBeVisible({ timeout: 10_000 });
});

test('rename, retype, set balances, add a pocket, drop and undo', async () => {
  await expect(menu().getByRole('option')).toHaveText([
    /Main Account/,
    /Dailies/,
    /Miscs/,
    /ADD ACCOUNT/,
    /ADD PROJECT/,
  ]);
  // Tap the picked row again to rename it.
  await menu()
    .getByRole('option', { name: /Main Account/ })
    .tap();
  await page.getByRole('textbox', { name: 'Account name' }).fill('BCA');
  await page.keyboard.press('Enter');
  await expect(menu().getByRole('option').first()).toContainText('BCA');

  await page.getByRole('button', { name: 'TYPE ▾' }).tap();
  await page
    .getByRole('dialog', { name: 'Type of BCA' })
    .getByRole('option', { name: /DEBIT CARD/ })
    .tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: /^Balance/ }).tap();
  const pad = page.getByRole('dialog', { name: 'Balance in BCA' });
  for (const k of ['5', '000', '000'])
    await pad.getByRole('button', { name: k, exact: true }).tap();
  await expect(pad.locator('.k-amt')).toHaveText('Rp5.000.000');
  await pad.getByRole('button', { name: 'SET ▸' }).tap();
  await expect(pad).toBeHidden();

  // The title bar's close button leaves it as it was.
  await page.getByRole('button', { name: /^Balance/ }).tap();
  await pad.getByRole('button', { name: 'Close' }).tap();
  await expect(pad).toBeHidden();

  await page.getByRole('button', { name: '+ POCKET' }).tap();
  const pocket = page.getByRole('dialog', { name: /Pocket 1 in BCA/ });
  await pocket.getByRole('textbox', { name: 'Pocket name' }).fill('Rent');
  await page.keyboard.press('Enter');
  await page.keyboard.type('2j'); // J adds 000000: Rp2.000.000
  await page.keyboard.press('Enter');
  await expect(pocket).toBeHidden();
  // A pocket starts From Balance: Rent is carved out of BCA's balance, the total stays.
  await expect(menu().getByRole('option').first()).toContainText('Rp5.000.000');
  await expect(page.getByRole('button', { name: 'Balance, Rp3.000.000' })).toBeVisible();

  // A balance can take from another account (its balance or a pocket, in a tree); a typed sum is worked out; more
  // than the source holds is refused; undo puts it back.
  await menu()
    .getByRole('option', { name: /Dailies/ })
    .tap();
  await page.getByRole('button', { name: /^Balance/ }).tap();
  const dp = page.getByRole('dialog', { name: 'Balance in Dailies' });
  await page.keyboard.type('4j');
  await dp.getByRole('radio', { name: 'OTHER ACCOUNT' }).tap();
  await expect(dp.getByRole('radio', { name: /^BCA/ })).toHaveAttribute('aria-checked', 'true');
  await expect(dp.getByRole('radio', { name: /^Rent/ })).toBeVisible();
  await dp.getByRole('button', { name: 'SET ▸' }).tap();
  await expect(dp).toBeVisible();
  await expect(dp.getByRole('alert')).toContainText("BCA's balance has Rp3.000.000");
  await page.keyboard.press('Delete');
  await page.keyboard.type('500000*2+(');
  await expect(dp.locator('.k-amt')).toHaveText('Rp1.000.000'); // half-typed: what it comes to so far
  await expect(dp.locator('.k-sum')).toHaveClass(/bad/);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(dp.locator('.k-amt')).toHaveText('Rp1.000.000');
  await expect(dp.locator('.k-sum')).not.toHaveClass(/bad/);
  await page.keyboard.press('Enter');
  await expect(dp).toBeHidden();
  await expect(menu().getByRole('option').first()).toContainText('Rp4.000.000');
  await expect(menu().getByRole('option', { name: /Dailies/ })).toContainText('Rp1.000.000');
  await page.getByRole('button', { name: 'UNDO' }).tap();
  await expect(menu().getByRole('option').first()).toContainText('Rp5.000.000');

  await menu().getByRole('option', { name: /Miscs/ }).tap();
  await page.getByRole('button', { name: 'DROP' }).tap();
  await expect(menu().getByRole('option', { name: /Miscs/ })).toContainText('DROPPED');
  await page.getByRole('button', { name: 'UNDO' }).tap();
  await expect(menu().getByRole('option', { name: /Miscs/ })).not.toContainText('DROPPED');
  await page.getByRole('button', { name: 'DROP' }).tap();
});

test('moves money between two pockets of one account, with a sum typed on the keys', async () => {
  // The owner's OVO: Rp500.000 typed in and all of it put in Food, so the balance is Rp0.
  await menu()
    .getByRole('option', { name: /Dailies/ })
    .tap();
  await page.getByRole('button', { name: /^Balance/ }).tap();
  const pad = page.getByRole('dialog', { name: /in Dailies$/ });
  const keys = async (...ks: string[]) => {
    for (const k of ks) await pad.getByRole('button', { name: k, exact: true }).tap();
  };
  await keys('5', '0', '0', '000', 'SET ▸');
  await expect(pad).toBeHidden();
  for (const name of ['Food', 'Transportation']) {
    await page.getByRole('button', { name: '+ POCKET' }).tap();
    await pad.getByRole('textbox', { name: 'Pocket name' }).fill(name);
    await page.keyboard.press('Enter');
    if (name === 'Food') await keys('5', '0', '0', '000', 'SET ▸');
    else await keys('1', '8', '000', 'Plus', '2', '000');
    if (name === 'Food') await expect(pad).toBeHidden();
  }
  // The empty balance is not offered; Food gives, and the account's total stays.
  await expect(pad.getByRole('radio', { name: 'FROM BALANCE' })).toHaveCount(0);
  await expect(pad.getByRole('radio', { name: 'FROM POCKET' })).toBeChecked();
  await expect(pad.getByRole('radio', { name: /^Food/ })).toContainText('Rp500.000 → Rp480.000');
  await expect(pad).toContainText('Rp500.000 · SAME');
  await keys('SET ▸');
  await expect(pad).toBeHidden();
  await expect(menu().getByRole('option', { name: /Dailies/ })).toContainText('Rp500.000');
  await expect(page.getByRole('button', { name: 'Balance, Rp0' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Transportation/ })).toContainText('Rp20.000');
});

test('adds a project already running, tied to the account it pays into', async () => {
  const add = menu().getByRole('option', { name: 'ADD PROJECT' });
  await add.tap(); // picks the row: the panel says what a project is
  await expect(page.getByText('It pays you a share each round')).toBeVisible();
  await add.tap();
  const form = page.getByRole('dialog', { name: 'Project 1' });
  await expect(form.getByRole('button', { name: 'Enter the amount' })).toBeDisabled();
  await form.getByRole('button', { name: 'Close' }).tap();
  await expect(form).toBeHidden();

  // Without its terms it can't be saved: CONFIRM opens it.
  await page.getByRole('button', { name: 'CONFIRM ▸' }).tap();
  await expect(page.getByText('Project 1 NEEDS ITS AMOUNT + TERMS')).toBeVisible();
  await form.getByRole('textbox', { name: 'Money in it now' }).fill('5000000');
  await form.getByRole('radio', { name: '4%' }).tap();
  await form.getByRole('combobox', { name: 'Pays into' }).selectOption({ label: 'BCA' });
  await expect(form.getByText('+Rp200.000')).toBeVisible();
  await form.getByRole('button', { name: 'SET PROJECT' }).tap();
  await expect(form).toBeHidden();
  const row = menu().getByRole('option', { name: /Project 1/ });
  await expect(row).toContainText('4% → BCA');
  await expect(row).toContainText('Rp5.000.000');

  // The two add buttons stay in sight, however far the list is scrolled.
  await menu().evaluate(list => list.scrollTo(0, 0));
  await expect(add).toBeInViewport({ ratio: 0.95 }); // WebKit clips a fraction of a pixel

  // A name used twice would be refused halfway through the save: CONFIRM asks for another one first.
  const name = page.getByRole('textbox', { name: 'Account name' });
  await page.getByRole('button', { name: 'RENAME' }).tap();
  await name.fill('BCA');
  await name.press('Enter');
  await page.getByRole('button', { name: 'CONFIRM ▸' }).tap();
  await expect(page.getByText('BCA IS THERE TWICE. RENAME ONE')).toBeVisible();
  await name.fill('Project 1');
  await name.press('Enter');
  await expect(row).toBeVisible();
});

test('the guide has two tabs and closes on a tap outside', async () => {
  await page.getByRole('button', { name: 'Guide and controls' }).tap();
  const guide = page.getByRole('dialog', { name: 'Guide and controls' });
  await expect(guide.getByRole('tabpanel', { name: 'GUIDE' })).toContainText('START HERE');
  await guide.getByRole('tab', { name: 'CONTROLS' }).tap();
  await expect(guide.getByRole('tabpanel', { name: 'CONTROLS' })).toContainText('KEYPAD');
  await page.mouse.click(5, 5);
  await expect(guide).toBeHidden();
});

test('confirm saves names, types, balances and pockets, then Home', async () => {
  await page.getByRole('button', { name: 'CONFIRM ▸' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Confirm changes' });
  await expect(sheet).toContainText('WAS Main Account');
  await expect(sheet).toContainText('PROJECT · 4% · 14 DAYS · PAYS INTO BCA · ALREADY RUNNING');
  await sheet.getByRole('button', { name: 'CONFIRM ▸' }).tap();
  await expect(page.getByRole('img', { name: 'Centient' })).toBeVisible();

  const live = (await catalog()).accounts.filter(a => !a.archived_at).map(a => [a.name, a.kind]);
  expect(live).toEqual(
    expect.arrayContaining([
      ['BCA', 'DEBIT_CARD'],
      ['Dailies', 'EWALLET'],
    ]),
  );
  expect(live.map(a => a[0])).not.toContain('Miscs');
  const b = await balances();
  expect(b.accounts.find(a => a.name === 'BCA')!.balance).toBe(5_000_000);
  expect(b.envelopes.find(e => e.name === 'Rent')!.balance).toBe(2_000_000);
  expect(b.accounts.find(a => a.name === 'Dailies')!.balance).toBe(500_000);
  expect(b.envelopes.find(e => e.name === 'Food')!.balance).toBe(480_000);
  expect(b.envelopes.find(e => e.name === 'Transportation')!.balance).toBe(20_000);
  // The project is there and running; no money left BCA for it (checked above: still Rp5.000.000).
  const { items } = await (await page.request.get('/api/projects')).json();
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ name: 'Project 1', balance: 5_000_000, ratePct: 4 });
  expect(items[0].paysIntoId).toBe((await catalog()).accounts.find(a => a.name === 'BCA')!.id);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'ACCOUNTS' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'CLICK TO START' })).toHaveCount(0);
});

test('Money: a pocket is filled from one that has money, never from an empty balance', async () => {
  await page.getByRole('button', { name: 'Money', exact: true }).tap();
  await page.getByRole('button', { name: /Dailies/ }).tap();
  await page.getByRole('button', { name: /^Transportation/ }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Add money' }).tap();
  const move = page.getByRole('dialog', { name: 'Add money to Transportation' });
  await expect(move.getByRole('combobox', { name: 'From' }).locator('option:checked')).toHaveText(
    'Food · Rp480.000',
  );
  const amount = move.getByRole('textbox', { name: 'Amount' });
  await amount.fill('500000');
  await expect(move.getByRole('button', { name: 'Food has Rp480.000' })).toBeDisabled();
  await move.getByRole('combobox', { name: 'From' }).selectOption({ label: 'Balance · Rp0' });
  await expect(move.getByRole('button', { name: 'Balance has Rp0' })).toBeDisabled();
  await move.getByRole('combobox', { name: 'From' }).selectOption({ label: 'Food · Rp480.000' });
  await amount.fill('30000');
  await move.getByRole('button', { name: 'Move', exact: true }).tap();
  await expect(move).toBeHidden();
  await sent(page);
  const b = await balances();
  expect(b.accounts.find(a => a.name === 'Dailies')!.balance).toBe(500_000);
  expect(b.envelopes.find(e => e.name === 'Food')!.balance).toBe(450_000);
  expect(b.envelopes.find(e => e.name === 'Transportation')!.balance).toBe(50_000);
});
