// End to end: first run (the night menu) with the three starting accounts, categories (ten broad ones, deleting one), list
// borders, the account hand, pockets inside an account (a list; Move money between pockets and accounts), crypto accounts, pay later installments
// with per-person payments and proof of payment, entry icons and swipe actions, the receipt form, accounts in any currency,
// the Budget forecast, budgets per currency, and temporary budgets with their history.
// One workspace (dev sign-in), so tests run in order.
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { sent } from './sent';
import { showsWholeSums } from './whole';

test.describe.configure({ mode: 'serial' });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.goto('/');
});
test.afterAll(async () => {
  // Reset so the next project (another browser) starts from a fresh first run too.
  await page.request.post('/api/workspace/reset');
  await page.close();
});

const api = (path: string, init?: { method?: string; data?: unknown }) =>
  page.request.fetch(`/api${path}`, { method: init?.method ?? 'GET', data: init?.data });
type Acc = {
  id: string;
  name: string;
  kind: string;
  kept_until: string | null;
  default_envelope_id: string;
  currency_code: string;
};
const accounts = async () => {
  await sent(page);
  return (await (await api('/catalog')).json()).accounts as Acc[];
};
const accountId = async (name: string) => (await accounts()).find(a => a.name === name)!.id;
const balances = async () => {
  await sent(page);
  return (await (await api('/balances')).json()) as {
    accounts: { name: string; balance: number }[];
    envelopes: {
      id: string;
      name: string;
      account_id: string;
      balance: number;
      color: string | null;
    }[];
  };
};
const balance = async (name: string) =>
  (await balances()).accounts.find(a => a.name === name)!.balance;
const tab = (name: string) => page.getByRole('button', { name, exact: true });
/** A row of the Menu tab's list. */
const menuRow = (name: string) => page.getByRole('option', { name, exact: true });
const cards = () => page.getByRole('group', { name: 'Accounts' });

test('first run: the night menu sets starting balances, then Home', async () => {
  expect((await accounts()).map(a => [a.name, a.kind])).toEqual([
    ['Dailies', 'EWALLET'],
    ['Main Account', 'BANK'],
    ['Miscs', 'DEBIT_CARD'],
  ]);
  await page.getByRole('button', { name: 'CLICK TO START' }).tap();
  const menu = page.getByRole('listbox', { name: 'Accounts' });
  await expect(menu).toBeVisible({ timeout: 10_000 });
  const setMain = async (digits: string) => {
    await page.getByRole('button', { name: /^Balance/ }).tap();
    await page.keyboard.type(digits);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await setMain('5000000'); // Main Account is picked first
  await menu.getByRole('option', { name: /Dailies/ }).tap();
  await setMain('300000');
  // A pocket From Balance is carved out of the balance: Dailies stays 300.000 (Transportation case).
  await page.getByRole('button', { name: '+ POCKET' }).tap();
  const sheet = page.getByRole('dialog', { name: /in Dailies$/ });
  await sheet.getByRole('textbox', { name: 'Pocket name' }).fill('Transportation');
  for (const k of ['1', '0', '0', '000'])
    await sheet.getByRole('button', { name: k, exact: true }).tap();
  await expect(sheet.getByRole('radio', { name: 'FROM BALANCE' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(sheet).toContainText('Rp300.000 · SAME');
  await sheet.getByRole('radio', { name: 'NEW MONEY' }).tap();
  await expect(sheet).toContainText('Rp400.000 ↑');
  await sheet.getByRole('radio', { name: 'FROM BALANCE' }).tap();
  await sheet.getByRole('button', { name: 'SET ▸' }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menu.getByRole('option', { name: /Dailies/ })).toContainText('Rp300.000');
  await expect(page.getByRole('button', { name: 'Balance, Rp200.000' })).toBeVisible();
  // Deleting it asks; back to balance keeps the total.
  await page.getByRole('button', { name: /^Transportation/ }).tap();
  await page
    .getByRole('dialog', { name: /in Dailies$/ })
    .getByRole('button', { name: 'DELETE', exact: true })
    .tap();
  await page
    .getByRole('dialog', { name: 'Delete Transportation' })
    .getByRole('button', { name: 'BACK TO BALANCE' })
    .tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Balance, Rp300.000' })).toBeVisible();
  await page.getByRole('button', { name: 'CONFIRM ▸' }).tap();
  await page
    .getByRole('dialog', { name: 'Confirm changes' })
    .getByRole('button', { name: 'CONFIRM ▸' })
    .tap();
  await expect(page.getByRole('img', { name: 'Centient' })).toBeVisible();
  expect(await balance('Main Account')).toBe(5_000_000);
  // All accounts: the hero is the total of every account; no budget yet, so the card under it says so.
  await expect(page.getByRole('heading', { name: 'Your money' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No budget yet' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'ACCOUNTS' })).toHaveCount(0); // onboarded once
});

test('only the ten broad spending categories are offered', async () => {
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  const sheet = page.getByRole('dialog', { name: 'New entry' });
  const category = sheet.getByRole('combobox', { name: 'Category' });
  await expect(category).toBeVisible(); // the sheet is downloaded on first use
  const options = await category.locator('option').allTextContents();
  expect(options.slice(1)).toEqual([
    'Education',
    'Family & Giving',
    'Fees & Interests',
    'Food & Drink',
    'Fun',
    'Health',
    'Home & Bills',
    'Other',
    'Shopping',
    'Transport',
  ]);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('deleting a category moves its entries to another one', async () => {
  const fun = (
    (await (await api('/catalog')).json()).categories as { id: string; name: string }[]
  ).find(c => c.name === 'Fun')!.id;
  expect(
    (
      await api('/transactions', {
        method: 'POST',
        data: {
          type: 'EXPENSE',
          accountId: await accountId('Dailies'),
          categoryId: fun,
          amount: 50_000,
          date: '2026-10-20',
          merchant: 'Timezone',
        },
      })
    ).ok(),
  ).toBe(true);
  await tab('Menu').tap();
  await menuRow('Settings').tap();
  await page.getByRole('button', { name: /^Spending/ }).tap(); // categories start folded
  await page.getByRole('button', { name: /Fun/ }).first().tap();
  await page
    .getByRole('dialog', { name: 'Fun' })
    .getByRole('button', { name: 'Delete category' })
    .tap();
  const sheet = page.getByRole('dialog', { name: 'Delete Fun' });
  await expect(sheet.getByRole('combobox', { name: 'Move its entries to' })).toHaveValue(/.+/);
  await sheet
    .getByRole('combobox', { name: 'Move its entries to' })
    .selectOption({ label: 'Other' });
  await sheet.getByRole('button', { name: 'Delete category' }).tap();
  await expect(page.getByText('Deleted Fun')).toBeVisible();
  const cats = ((await (await api('/catalog')).json()).categories as { name: string }[]).map(
    c => c.name,
  );
  expect(cats).not.toContain('Fun');
  const entries = (await (await api('/entries?limit=10')).json()).items as {
    command: { merchant?: string; categoryId: string };
  }[];
  const other = (
    (await (await api('/catalog')).json()).categories as { id: string; name: string }[]
  ).find(c => c.name === 'Other')!.id;
  expect(
    entries.find(e => e.command?.merchant?.toLowerCase() === 'timezone')!.command.categoryId,
  ).toBe(other);
});

test('lists have one even hairline on the rounded card', async () => {
  const list = page.locator('.k-list[class*="rounded"]').first();
  await expect(list).toHaveCSS('border-top-width', '1px');
  await expect(list).toHaveCSS('border-bottom-width', '1px');
  await expect(list.locator('> ul')).toHaveCSS('border-top-width', '0px');
});

test('accounts are a hand you turn: drag sideways and it settles on (and picks) the next card', async () => {
  await tab('Money').tap();
  for (const a of [
    {
      name: 'Kredivo',
      kind: 'PAYLATER',
      creditLimit: 5_000_000,
      statementDay: 20,
      dueDay: 5,
      openingBalance: -1_788_000,
    },
    { name: 'Jago', kind: 'BANK' },
    { name: 'Mandiri', kind: 'BANK' },
  ]) {
    expect((await api('/accounts', { method: 'POST', data: a })).ok()).toBe(true);
  }
  await page.reload();
  await tab('Money').tap();
  // One fan for any count: six cards, the middle one highest, the outer ones lower and tilted.
  await expect(cards().locator('[data-slot]')).toHaveCount(6);
  const mid = async (name: string) => {
    const b = (await cards()
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const box = (await cards().boundingBox())!;
  const centre = box.x + box.width / 2;
  // Money opens with one card picked already (Home's account, else the first).
  const picked = cards().getByRole('button', { pressed: true });
  await expect(picked).toHaveCount(1);
  const first = (await picked.getAttribute('aria-label'))!.split(',')[0];
  // Turn the hand: drag left by about a card.
  await page.mouse.move(centre, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(centre - 110, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(picked).not.toHaveAttribute('aria-label', new RegExp(`^${first},`));
  const name = (await picked.getAttribute('aria-label'))!.split(',')[0];
  await expect(page.getByText(name, { exact: true }).last()).toBeVisible(); // its details opened below
  await expect.poll(async () => Math.abs((await mid(name)).x - centre)).toBeLessThan(4); // settled in the middle
  // The cards beside it stay visible: the picked card does not cover their centres.
  const others = await cards().getByRole('button', { pressed: false }).all();
  expect(others.length).toBe(5);
});

/** Home on "All accounts" (picking a card on Money picks that account on Home too). */
async function showAll() {
  const chip = page.getByRole('button', { name: /^Showing .*\. Change account$/ });
  if ((await chip.getAttribute('aria-label'))!.startsWith('Showing all accounts')) return;
  await chip.tap();
  const all = page
    .getByRole('dialog', { name: 'Pick an account' })
    .getByRole('button', { name: /^All accounts/ });
  await all.focus();
  await all.press('Enter');
  await expect(page.getByRole('button', { name: /^Showing all accounts/ })).toBeVisible();
}

/** Picks an account card the way a keyboard user would: focus turns the hand to it, Enter picks it. */
async function pick(name: string) {
  const card = cards().getByRole('button', { name: new RegExp(`^${name}`) });
  if ((await card.getAttribute('aria-pressed')) === 'true') return;
  await card.focus();
  await card.press('Enter');
  await expect(card).toHaveAttribute('aria-pressed', 'true');
}

test('tapping the account Home already shows keeps it (v2 #8)', async () => {
  await tab('Home').tap();
  const chip = page.getByRole('button', { name: /^Showing .*\. Change account$/ });
  for (let n = 0; n < 2; n++) {
    await chip.tap();
    const dailies = page
      .getByRole('dialog', { name: 'Pick an account' })
      .getByRole('button', { name: /^Dailies/ });
    await dailies.focus();
    await dailies.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Pick an account' })).toBeHidden();
    await expect(page.getByRole('button', { name: /^Showing Dailies/ })).toBeVisible();
  }
  await showAll();
  await tab('Money').tap(); // where the next test starts
});

test('pockets live inside an account: add one, move money in, the account balance stays', async () => {
  await pick('Main Account');
  const pockets = page.getByRole('region', { name: 'Pockets in Main Account' });
  await expect(pockets).toContainText('Set money aside'); // Main is the account's balance, not a pocket
  await pockets.getByRole('button', { name: 'New pocket' }).tap();
  const add = page.getByRole('dialog', { name: 'New pocket in Main Account' });
  await add.getByRole('textbox', { name: 'Name' }).fill('Rent');
  await add.getByRole('radio', { name: 'Lilac' }).tap();
  await add.getByRole('button', { name: 'Add pocket' }).tap();
  await expect(add).toBeHidden();
  await expect(page.getByText('Rp5.000.000 in total')).toHaveCount(0); // an empty pocket doesn't split the balance
  // A card opens the pocket's actions (by keyboard here: the closing sheet hands focus back to the card).
  await pockets.getByRole('button', { name: /^Rent,/ }).focus();
  await page.keyboard.press('Enter');
  await page
    .getByRole('dialog', { name: /^Rent/ })
    .getByRole('button', { name: 'Add money' })
    .focus();
  await page.keyboard.press('Enter');
  const move = page.getByRole('dialog', { name: 'Add money to Rent' });
  // It opens once the actions sheet is gone, so the focus handed back doesn't land behind it.
  await expect(page.getByRole('dialog', { name: /^Rent/ })).toBeHidden();
  await expect.poll(() => move.evaluate(d => d.contains(document.activeElement))).toBe(true);
  await move.getByRole('textbox', { name: 'Amount' }).fill('(1000000+500000');
  await expect(move.getByRole('button', { name: 'Check the amount' })).toBeDisabled();
  await move.getByRole('textbox', { name: 'Amount' }).fill('(1000000+500000)*2/2'); // a sum, worked out
  await expect(move).toContainText('= Rp1.500.000');
  await move.getByRole('button', { name: 'Move' }).tap();
  await expect(move).toBeHidden();
  const b = await balances();
  const main = (await accounts()).find(a => a.name === 'Main Account')!;
  const inAccount = b.envelopes.filter(e => e.account_id === main.id);
  expect(inAccount.find(e => e.name === 'Rent')).toMatchObject({
    balance: 1_500_000,
    color: '#c3b1ff',
  });
  expect(inAccount.find(e => e.name === 'Main')!.balance).toBe(3_500_000);
  expect(await balance('Main Account')).toBe(5_000_000);
  // The hero is the free balance, the total sits under it.
  await expect(page.getByText('Rp5.000.000 in total')).toBeVisible();
  // Set aside means it's no longer free to spend. Picking on Money picked Main Account on Home too; show them all.
  await tab('Home').tap();
  await expect(
    page.getByRole('button', { name: 'Showing Main Account. Change account' }),
  ).toBeVisible();
  await showAll();
  // All accounts: the total of every account, money set aside in pockets included.
  await expect(page.getByRole('region', { name: 'Your money' })).toContainText('Your money');
});

test('a crypto account has no pockets yet and keeps its balance', async () => {
  const r = await api('/accounts', {
    method: 'POST',
    data: { name: 'TokoCrypto', kind: 'EXCHANGE', currency: 'BTC', openingBalance: 250_000 },
  });
  expect(r.ok()).toBe(true);
  expect(await balance('TokoCrypto')).toBe(250_000);
  await page.reload();
  await tab('Money').tap();
  await pick('TokoCrypto');
  await expect(page.getByRole('region', { name: 'Pockets in TokoCrypto' })).toContainText(
    'Set money aside',
  );
});

test("pay later: add a shared plan; your share rides the card bill, Brother's is marked with proof", async () => {
  await pick('Kredivo');
  await page.getByRole('button', { name: 'Add installments' }).tap();
  const form = page.getByRole('dialog', { name: 'Add installments' });
  await form.getByRole('textbox', { name: 'What' }).fill('iPhone');
  await form.getByRole('textbox', { name: 'Each installment' }).fill('894000');
  await form.locator('li', { hasText: 'Already paid' }).getByRole('button').last().tap(); // 1 already paid
  await form.getByRole('button', { name: '+ Add a person' }).tap();
  await form.getByRole('textbox', { name: 'Person 1' }).fill('Brother');
  await expect(form.getByText('2 people · Rp447.000 each')).toBeVisible();
  await form.getByRole('button', { name: 'Add installments' }).tap();
  await expect(form).toBeHidden();

  // Brother's remaining half (2 x 447k) is now owed to me.
  expect(await balance('Brother')).toBe(894_000);
  await page.getByRole('button', { name: /iPhone, 1 of 3 paid/ }).tap();
  const plan = page.getByRole('dialog', { name: 'iPhone' });
  // Your share has no pay key: the card's bill pays it.
  await expect(plan.locator('[data-installment="2"] [data-party="You"]')).toContainText(
    'On the card bill',
  );
  await expect(plan.getByRole('button', { name: /Mark your share/ })).toHaveCount(0);

  await plan.getByRole('button', { name: "Mark Brother's share of installment 2 paid" }).tap();
  await expect(
    plan.getByRole('button', { name: "Mark Brother's share of installment 2 unpaid" }),
  ).toBeVisible();
  expect(await balance('Brother')).toBe(447_000);
  expect(await balance('Kredivo')).toBe(-1_788_000 + 447_000);

  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  await plan
    .getByLabel('Attach proof for Brother, installment 2')
    .setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: png });
  const link = plan.getByRole('link', { name: 'proof.png' });
  await expect(link).toBeVisible();
  const file = await api((await link.getAttribute('href'))!.replace('/api', ''));
  expect(file.status()).toBe(200);
  expect(file.headers()['content-type']).toBe('image/png');
  await page.keyboard.press('Escape');
  // Slice 2 rides the next bill: paid once that bill is, not by Brother's half.
  await expect(page.getByRole('button', { name: /iPhone, 1 of 3 paid/ })).toBeVisible();
});

test('a plan only you pay has no pay key and no proof of payment', async () => {
  const r = await api('/installments', {
    method: 'POST',
    data: {
      accountId: await accountId('Kredivo'),
      name: 'Shoes',
      amountPerInstallment: 200_000,
      installments: 2,
      paidCount: 0,
      myShare: 200_000,
      others: [],
      alreadyInBalance: true,
    },
  });
  expect(r.status()).toBe(201);
  await page.reload();
  await tab('Money').tap();
  await pick('Kredivo');
  await page.getByRole('button', { name: /Shoes, 0 of 2 paid/ }).tap();
  const plan = page.getByRole('dialog', { name: 'Shoes' });
  await expect(plan.getByRole('region', { name: 'Next installment' })).toContainText(
    /NEXT\s*[A-Z]{3} bill\s*Rp200\.000/,
  );
  await expect(plan.getByRole('button', { name: /Mark .* paid/ })).toHaveCount(0);
  await expect(plan.getByText(/Attach proof/)).toHaveCount(0);
});

test('an entry gets its own emoji, remembered for its merchant', async () => {
  const cat = (await (await api('/catalog')).json()).categories as { id: string; name: string }[];
  const today = (await (await api('/me')).json()).today as string;
  await api('/transactions', {
    method: 'POST',
    data: {
      type: 'EXPENSE',
      accountId: await accountId('Dailies'),
      categoryId: cat[0].id,
      amount: 20_000,
      date: today,
      merchant: 'Arcade',
    },
  });
  await page.reload();
  await tab('Home').tap();
  await showAll();
  const row = page.locator('.entry-row', { hasText: 'Arcade' });
  await row.getByRole('button', { name: /Change the icon/ }).tap();
  const sheet = page.getByRole('dialog', { name: 'Icon for Arcade' });
  await sheet.getByRole('button', { name: '🎮' }).tap();
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(sheet).toBeHidden();
  await expect(row.getByRole('button', { name: /Change the icon/ })).toContainText('🎮');
  const entries = (await (await api('/entries?limit=20')).json()).items as {
    icon: string | null;
    command: { merchant?: string };
  }[];
  expect(entries.find(e => e.command?.merchant?.toLowerCase() === 'arcade')!.icon).toBe('🎮');
});

test('swiping a row left unlocks edit and delete; deleting can be undone, then goes', async () => {
  const row = page.locator('.entry-row', { hasText: 'Arcade' });
  await row.scrollIntoViewIfNeeded();
  // A slow phone: press, slide 40px, let go and the click all land before the next frame. Still a drag, not a tap
  // (CI's WebKit once opened the entry it swiped). Sent as a second finger, which motion ignores: a drag it saw
  // start after its release stayed stuck and the real swipe below never moved the row.
  await row.getByRole('button', { name: /^Arcade/ }).evaluate(el => {
    const r = el.getBoundingClientRect();
    const at = (x: number, buttons: number) => ({
      bubbles: true,
      pointerId: 2,
      pointerType: 'touch',
      isPrimary: false,
      clientX: x,
      clientY: r.y + r.height / 2,
      buttons,
    });
    el.dispatchEvent(new PointerEvent('pointerdown', at(r.right - 20, 1)));
    el.dispatchEvent(new PointerEvent('pointermove', at(r.right - 60, 1)));
    el.dispatchEvent(new PointerEvent('pointerup', at(r.right - 60, 0)));
    el.dispatchEvent(new MouseEvent('click', at(r.right - 60, 0)));
  });
  await expect(page.getByRole('dialog', { name: 'Edit' })).toHaveCount(0);
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 180, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  const del = row.getByRole('button', { name: 'Delete Arcade' });
  await expect(del).toHaveCSS('opacity', '1');
  await del.click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click(); // changed my mind
  await expect(page.locator('.entry-row', { hasText: 'Arcade' })).toHaveCount(1);
  // The edit sheet only saves now.
  await page
    .locator('.entry-row', { hasText: 'Arcade' })
    .getByRole('button', { name: /^Arcade/ })
    .click();
  const edit = page.getByRole('dialog', { name: 'Edit' });
  await expect(edit.getByRole('button', { name: 'Save' })).toBeVisible();
  // The sheet deletes too (as the swipe does), below Save.
  await expect(edit.getByRole('button', { name: 'Delete' })).toBeVisible();
});

test('pockets are a list; Move money goes to another account too; patterns differ', async () => {
  await page.keyboard.press('Escape'); // the edit sheet from the test before
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await tab('Money').tap();
  await pick('Main Account');
  const pockets = page.getByRole('region', { name: 'Pockets in Main Account' });
  await expect(pockets.getByRole('button', { name: /^Rent,/ })).toBeVisible();
  const before = await balance('Jago');
  await pockets.getByRole('button', { name: 'Move money' }).tap();
  const move = page.getByRole('dialog', { name: 'Move money' });
  await move.getByRole('combobox', { name: 'To' }).selectOption({ label: 'Jago' });
  await move.getByRole('textbox', { name: 'Amount' }).fill('100000');
  await move.getByRole('button', { name: 'Move' }).tap();
  await expect(move).toBeHidden();
  expect(await balance('Jago')).toBe(before + 100_000);
  const all = (await (await api('/catalog')).json()).envelopes as {
    account_id: string;
    pattern: number;
    archived_at: string | null;
  }[];
  const main = await accountId('Main Account');
  const mine = all.filter(e => e.account_id === main && !e.archived_at).map(e => e.pattern);
  expect(new Set(mine).size).toBe(mine.length);
});

test('a manual entry is a receipt: type the title, pick a pocket stamp, enter the total', async () => {
  await tab('Home').tap();
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  const sheet = page.getByRole('dialog', { name: 'New entry' });
  await sheet
    .getByRole('textbox', { name: 'What was it?' })
    .pressSequentially('Sewa', { delay: 20 });
  await sheet.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Home & Bills' });
  await sheet.getByRole('combobox', { name: 'Paid with' }).selectOption({ label: 'Main Account' });
  await sheet
    .getByRole('group', { name: 'From pocket' })
    .getByRole('button', { name: 'RENT' })
    .tap();
  await sheet.getByRole('textbox', { name: 'Amount' }).fill('100000');
  // The date line opens our calendar, not the browser's (v2 #3): today outlined, arrows move, Escape closes
  // only the calendar, Enter picks.
  const date = sheet.getByRole('button', { name: /^Date,/ });
  await date.tap();
  const cal = sheet.getByRole('group', { name: 'Date calendar' });
  await expect(cal.locator('[aria-current="date"]')).toHaveAttribute('data-date', jakartaDay());
  await page.keyboard.press('Escape');
  await expect(cal).toBeHidden();
  await expect(sheet).toBeVisible();
  await date.tap();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(cal).toBeHidden();
  await expect(date).toHaveAttribute('data-value', jakartaDay());
  await sheet.getByRole('button', { name: 'Log it' }).tap();
  await expect(sheet).toBeHidden();
  // The sheet closes first and the entry is sent after it: 1.5jt set aside, 100rb spent from it.
  await expect
    .poll(async () => (await balances()).envelopes.find(e => e.name === 'Rent')!.balance)
    .toBe(1_400_000);
  // Editing shows the same receipt, stamped, with only Save.
  await page
    .locator('.entry-row', { hasText: 'Sewa' })
    .getByRole('button', { name: /^Sewa/ })
    .click();
  const edit = page.getByRole('dialog', { name: 'Edit' });
  await expect(edit.getByText('EDITING')).toBeVisible();
  await expect(edit.getByRole('textbox', { name: 'What was it?' })).toHaveValue('Sewa');
  await expect(
    edit.getByRole('group', { name: 'From pocket' }).getByRole('button', { name: 'RENT' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
});

test('a split bill names people, re-divides live, and Equal resets it (Phase 1b)', async () => {
  await tab('Home').tap();
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  const sheet = page.getByRole('dialog', { name: 'New entry' });
  await sheet
    .getByRole('textbox', { name: 'What was it?' })
    .pressSequentially('Kado', { delay: 20 });
  await sheet.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Home & Bills' });
  await sheet.getByRole('combobox', { name: 'Paid with' }).selectOption({ label: 'Main Account' });
  await sheet.getByRole('textbox', { name: 'Amount' }).fill('100000');
  await sheet.getByRole('button', { name: '+ Split or note' }).tap();
  await expect(sheet.getByText('Just me', { exact: true })).toBeVisible(); // v2 #4: no "1 just you"
  for (let n = 0; n < 3; n++) await sheet.getByRole('button', { name: 'One person more' }).tap();
  await expect(sheet.getByText('4 people', { exact: true })).toBeVisible();
  const who = sheet.getByRole('group', { name: 'Who pays what' });
  await expect(who.getByRole('textbox', { name: 'Your share' })).toHaveValue('25.000');
  // Person 2 is Andi and pays only 10.000: the others (me, Person 3, Person 4) share the other 90.000.
  await who.getByRole('combobox', { name: 'Person 2 name' }).fill('Andi');
  await who.getByRole('textbox', { name: "Andi's share" }).fill('10000');
  await expect(who.getByRole('textbox', { name: 'Your share' })).toHaveValue('30.000');
  await who.getByRole('button', { name: 'Equal' }).tap();
  await expect(who.getByRole('textbox', { name: 'Your share' })).toHaveValue('25.000');
  // One person leaves: 3 people, 33.334 for me.
  await who.getByRole('button', { name: 'Remove Person 4' }).tap();
  await expect(who.getByRole('textbox', { name: 'Your share' })).toHaveValue('33.334');
  await who.getByRole('textbox', { name: "Andi's share" }).fill('50000');
  await who.getByRole('textbox', { name: "Person 3's share" }).fill('50000');
  await expect(who.getByRole('alert')).toContainText('Your share must be more than zero');
  await who.getByRole('textbox', { name: "Person 3's share" }).fill('20000');
  await expect(sheet.getByTestId('your-part')).toContainText('30.000'); // v2 #5: big number is my part
  await expect(sheet.getByText('BILL', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Log it' }).tap();
  await expect(sheet).toBeHidden();
  // Andi has his own tab with 50.000; deleting it removes the split again, so later tests are unaffected.
  expect(await balance('Andi')).toBe(50_000);
  await api(`/accounts/${await accountId('Andi')}`, { method: 'DELETE' });
});

test('joining a pot someone else runs saves just my share (Phase 1b)', async () => {
  await tab('Home').tap();
  await page.getByRole('button', { name: 'Add without typing' }).tap();
  const sheet = page.getByRole('dialog', { name: 'New entry' });
  await sheet
    .getByRole('textbox', { name: 'What was it?' })
    .pressSequentially('Pot kado', { delay: 20 });
  await sheet.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Home & Bills' });
  await sheet.getByRole('combobox', { name: 'Paid with' }).selectOption({ label: 'Main Account' });
  await sheet.getByRole('button', { name: '+ Split or note' }).tap();
  await sheet.getByRole('button', { name: /joining a pot/i }).tap();
  const pot = sheet.getByRole('group', { name: 'The pot' });
  await pot.getByRole('textbox', { name: 'Pot total' }).fill('100000');
  for (let n = 0; n < 2; n++)
    await pot.getByRole('button', { name: 'One person more in the pot' }).tap();
  await pot.getByRole('combobox', { name: 'Run by' }).fill('Andi');
  await expect(sheet.getByRole('textbox', { name: 'Amount' })).toHaveValue('25.000');
  const before = await balance('Main Account');
  await sheet.getByRole('button', { name: 'Log it' }).tap();
  await expect(sheet).toBeHidden();
  expect(await balance('Main Account')).toBe(before - 25_000);
  const entry = (
    (await (await api('/entries?limit=5')).json()).items as {
      id: string;
      command: { pot?: { total: number; people: number; manager: string } };
    }[]
  ).find(e => e.command?.pot)!;
  expect(entry.command.pot).toEqual({ total: 100_000, people: 4, manager: 'Andi' });
  await api(`/entries/${entry.id}`, { method: 'DELETE' });
});

test('a short person: I cover the rest from another account, or they pay the rest later (Phase 1b)', async () => {
  const fill = async (title: string) => {
    await tab('Home').tap();
    await page.getByRole('button', { name: 'Add without typing' }).tap();
    const sheet = page.getByRole('dialog', { name: 'New entry' });
    await sheet
      .getByRole('textbox', { name: 'What was it?' })
      .pressSequentially(title, { delay: 20 });
    await sheet.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Home & Bills' });
    await sheet
      .getByRole('combobox', { name: 'Paid with' })
      .selectOption({ label: 'Main Account' });
    await sheet.getByRole('textbox', { name: 'Amount' }).fill('100000');
    await sheet.getByRole('button', { name: '+ Split or note' }).tap();
    for (let n = 0; n < 3; n++) await sheet.getByRole('button', { name: 'One person more' }).tap();
    const who = sheet.getByRole('group', { name: 'Who pays what' });
    await who.getByRole('combobox', { name: 'Person 2 name' }).fill('Andi');
    await who.getByRole('textbox', { name: "Andi's share" }).fill('10000');
    return { sheet, who };
  };
  const main0 = await balance('Main Account');
  const daily0 = await balance('Dailies');

  // Cover the rest from Dailies: the bill on Main Account is 85.000, Dailies pays 15.000, Andi's tab holds 10.000.
  let { sheet, who } = await fill('Kado');
  await who
    .getByRole('combobox', { name: 'Andi is short' })
    .selectOption({ label: 'I cover the rest' });
  await who.getByRole('combobox', { name: 'I cover it with' }).selectOption({ label: 'Dailies' });
  await expect(who.getByText('You cover Rp15.000')).toBeVisible();
  await sheet.getByRole('button', { name: 'Log it' }).tap();
  await expect(sheet).toBeHidden();
  // The cover is its own entry, saved after the bill: wait for it rather than read once.
  await expect.poll(() => balance('Dailies')).toBe(daily0 - 15_000);
  expect(await balance('Main Account')).toBe(main0 - 85_000);
  expect(await balance('Andi')).toBe(10_000);
  const covering = (
    (await (await api('/entries?limit=10')).json()).items as {
      id: string;
      transactions: { note: string | null }[];
    }[]
  ).find(e => e.transactions.some(t => t.note?.startsWith("Covering Andi's part")))!;
  await api(`/entries/${covering.id}`, { method: 'DELETE' });
  await api(`/accounts/${await accountId('Andi')}`, { method: 'DELETE' });
  expect(await balance('Main Account')).toBe(main0);

  // Pays the rest later: Main Account pays all 100.000, Andi is put down for 25.000 and gave 10.000 into Dailies.
  ({ sheet, who } = await fill('Kado 2'));
  await who
    .getByRole('combobox', { name: 'Andi is short' })
    .selectOption({ label: 'Pays the rest later' });
  await who.getByRole('combobox', { name: 'They paid into' }).selectOption({ label: 'Dailies' });
  await sheet.getByRole('button', { name: 'Log it' }).tap();
  await expect(sheet).toBeHidden();
  await expect.poll(() => balance('Dailies')).toBe(daily0 + 10_000);
  expect(await balance('Main Account')).toBe(main0 - 100_000);
  expect(await balance('Andi')).toBe(15_000);
  await api(`/accounts/${await accountId('Andi')}`, { method: 'DELETE' });
  expect(await balance('Dailies')).toBe(daily0); // the entry went with the tab, and its payment with it
});

test('an account can be in any currency: search "yen", and its balance has no decimals', async () => {
  await tab('Menu').tap();
  await menuRow('Accounts & pockets').tap();
  await page.getByRole('button', { name: 'Add account' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Add account' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Yen');
  await sheet.getByRole('button', { name: 'Different currency' }).tap();
  await sheet.getByRole('button', { name: /^Currency/ }).tap();
  await sheet.getByRole('textbox', { name: 'Search' }).fill('yen');
  await sheet.getByRole('button', { name: 'JPY · Japanese Yen' }).tap();
  await expect(sheet.getByRole('button', { name: /^Currency/ })).toContainText(
    'JPY · Japanese Yen',
  );
  await sheet.getByRole('textbox', { name: /How much is in it now/ }).fill('1500');
  await sheet.getByRole('button', { name: 'Add account' }).tap();
  await expect(sheet).toBeHidden();
  expect((await accounts()).find(a => a.name === 'Yen')).toMatchObject({ currency_code: 'JPY' });
  expect(await balance('Yen')).toBe(1500);

  // Money: the yen balance prints whole, and the total keeps it apart (no rate is guessed).
  await tab('Money').tap();
  await expect(page.getByText('+ JPY 1,500 (not in the total)')).toBeVisible();
  await pick('Yen');
  await expect(page.getByText('JPY 1,500', { exact: true }).first()).toBeVisible();
});

// The server's clock can't be faked from the browser, so "day 2 of the cycle" comes from starting the month yesterday.
const jakartaDay = (offset = 0) =>
  new Date(Date.now() + 7 * 3600e3 + offset * 864e5).toISOString().slice(0, 10);
const categoryId = async (name: string) =>
  ((await (await api('/catalog')).json()).categories as { id: string; name: string }[]).find(
    c => c.name === name,
  )!.id;
const settingsCombos = async () =>
  page.getByRole('combobox').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));

test('the Budget forecast stays hidden until its start day, which is set on this device', async () => {
  await api('/workspace', {
    method: 'PATCH',
    data: { cycle_start_day: Number(jakartaDay(-1).slice(8)) },
  });
  await api('/budgets', {
    method: 'PUT',
    data: { categoryId: await categoryId('Food & Drink'), limit: 50_000_000 },
  });
  await page.reload();
  await tab('Money').tap();
  await expect(page.getByText('Forecast starts on day 3 · 1 day to go')).toBeVisible();

  // Settings: the row sits directly below "Month starts on day", with its footnote.
  await tab('Menu').tap();
  await menuRow('Settings').tap();
  await expect(page.getByRole('combobox', { name: 'Month starts on day' })).toBeVisible(); // loads on demand
  const names = await settingsCombos();
  expect(names[names.indexOf('Month starts on day') + 1]).toBe('Forecast starts on day');
  await expect(
    page.getByText("Hidden until this day, so a few early buys don't make it jump."),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Forecast starts on day' }).selectOption('5');
  await page.reload();
  await tab('Menu').tap();
  await menuRow('Settings').tap();
  await expect(page.getByRole('combobox', { name: 'Forecast starts on day' })).toHaveValue('5');
  await tab('Money').tap();
  await expect(page.getByText('Forecast starts on day 5 · 3 days to go')).toBeVisible();
});

test('budgets are grouped per currency, and the ? beside the heading explains the words', async () => {
  await api('/budgets', {
    method: 'PUT',
    data: { categoryId: await categoryId('Food & Drink'), currency: 'USD', limit: 5_000 },
  });
  await page.reload();
  await tab('Money').tap();
  const idr = page.getByText('Budgets in IDR', { exact: true });
  await expect(idr).toBeVisible();
  await expect(page.getByText(/^\d+ days? left this cycle$/)).toBeVisible();
  await expect(page.getByText('Budgets in USD', { exact: true })).toBeVisible();
  await expect(page.getByText('USD 0.00 of USD 50.00')).toBeVisible();

  const help = page.getByRole('button', { name: 'What the budget words mean' });
  const [title, button] = [(await idr.boundingBox())!, (await help.boundingBox())!];
  expect(Math.abs(title.y + title.height / 2 - (button.y + button.height / 2))).toBeLessThan(8); // same row
  expect(button.x).toBeGreaterThan(title.x + title.width); // title left, button right
  expect(page.viewportSize()!.width - (button.x + button.width)).toBeLessThan(40); // at the far right
  // Opened by keyboard: focus going back matters to keyboard users (Safari doesn't focus a tapped button, so a tap
  // leaves nothing to hand back to).
  await help.focus();
  await help.press('Enter');
  const guide = page.getByRole('dialog', { name: 'Budget words' });
  for (const word of ['On track', 'Likely over', 'Over'])
    await expect(guide.getByText(word, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(help).toBeFocused();
});

test('a pocket budget takes the pocket currency; a category budget picks one, rupiah first', async () => {
  await page.getByRole('button', { name: 'Set a budget' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Set a budget' });
  await sheet
    .getByRole('combobox', { name: 'Pocket' })
    .selectOption(`${await accountId('Yen')}:main`);
  await expect(sheet.getByText('Currency').locator('..').locator('..')).toContainText('JPY');
  await expect(sheet.getByRole('textbox', { name: 'Search' })).toHaveCount(0);
  await sheet.getByRole('combobox', { name: 'Pocket' }).selectOption('');
  await expect(sheet.getByRole('button', { name: /^Currency/ })).toContainText(
    'IDR · Indonesian Rupiah',
  );
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  // Leave the workspace on a 1st-of-the-month cycle and the default start day for later specs.
  await api('/workspace', { method: 'PATCH', data: { cycle_start_day: 1 } });
  await page.evaluate(() => localStorage.removeItem('centient:forecastStartDay'));
});

// "Nov 24", as temporary budgets write their dates.
const monthDay = (day: string) =>
  new Date(Date.parse(day)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

test('a temporary budget: the switch asks for a start and a length, and its row says when it ends', async () => {
  await page.reload();
  await tab('Money').tap();
  // Title left; History, then ?, on the right of the same row.
  const title = (await page.getByText(/^Budgets in IDR/).boundingBox())!;
  const history = page.getByRole('button', { name: 'Temporary budgets that ended' });
  const [h, q] = [
    (await history.boundingBox())!,
    (await page.getByRole('button', { name: 'What the budget words mean' }).boundingBox())!,
  ];
  expect(Math.abs(h.y - q.y)).toBeLessThan(2);
  expect(h.x).toBeGreaterThan(title.x + title.width);
  expect(q.x).toBeGreaterThan(h.x + h.width);
  await expect(history).toHaveText('History');
  await history.tap();
  const sheet = page.getByRole('dialog', { name: 'Temporary budgets' });
  await expect(
    sheet.getByText('Nothing here yet. Temporary budgets move here when they end.'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Set a budget' }).tap();
  const form = page.getByRole('dialog', { name: 'Set a budget' });
  await form.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Food & Drink' });
  await form.getByText('Temporary', { exact: true }).tap();
  await expect(form.getByRole('button', { name: /^Starts,/ })).toHaveAttribute(
    'data-value',
    jakartaDay(),
  );
  await expect(form.getByRole('combobox', { name: 'Lasts' })).toHaveValue('14');
  await expect(form.getByText(`Ends ${monthDay(jakartaDay(14))} at 00:00`)).toBeVisible();
  await expect(form.getByRole('textbox', { name: 'Limit for these 14 days' })).toBeVisible();
  await form.getByRole('combobox', { name: 'Lasts' }).selectOption('7');
  await expect(form.getByText(`Ends ${monthDay(jakartaDay(7))} at 00:00`)).toBeVisible();
  await form.getByRole('textbox', { name: 'Limit for these 7 days' }).fill('500000');
  await form.getByRole('button', { name: 'Save' }).tap();
  await expect(form).toBeHidden();

  // Under the cycle budget, tagged; the cycle one has no tag. An upcoming one says when it starts.
  await api('/budgets', {
    method: 'PUT',
    data: {
      categoryId: await categoryId('Food & Drink'),
      limit: 300_000,
      startsOn: jakartaDay(30),
      days: 3,
    },
  });
  await page.reload();
  await tab('Money').tap();
  // Rupiah cycle, its temporary ones, then the dollar budget.
  const rows = page.getByRole('listitem').filter({ hasText: 'Food & Drink' });
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).not.toContainText('Temporary');
  await expect(rows.nth(1)).toContainText(`Temporary Ends ${monthDay(jakartaDay(7))}`);
  await expect(rows.nth(2)).toContainText(`Temporary Starts ${monthDay(jakartaDay(30))}`);
});

test('an overlapping temporary budget is refused in a warning popup; back to back saves', async () => {
  await page.getByRole('button', { name: 'Set a budget' }).tap();
  const form = page.getByRole('dialog', { name: 'Set a budget' });
  await form.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Food & Drink' });
  await form.getByText('Temporary', { exact: true }).tap();
  await form.getByRole('textbox', { name: 'Limit for these 14 days' }).fill('400000');
  await form.getByRole('button', { name: 'Save' }).tap();
  const message = `You already have a temporary Food & Drink budget from ${monthDay(jakartaDay())} to ${monthDay(jakartaDay(6))}.`;
  const popup = page.getByRole('dialog').filter({ hasText: message });
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('button').filter({ hasText: /\w/ })).toHaveText(['OK']); // one button, beside the title bar's close
  await expect(page.getByRole('status')).not.toContainText(message);
  await popup.getByRole('button', { name: 'OK' }).tap();
  await expect(popup).toBeHidden();
  // The form is as it was.
  await expect(form.getByRole('combobox', { name: 'Category' })).toHaveValue(
    await categoryId('Food & Drink'),
  );
  await expect(form.getByRole('textbox', { name: 'Limit for these 14 days' })).toHaveValue(/400/);
  // Our calendar (v2 #3): it opens on the picked day; a week down, Enter picks it.
  await form.getByRole('button', { name: /^Starts,/ }).tap();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(form.getByRole('button', { name: /^Starts,/ })).toHaveAttribute(
    'data-value',
    jakartaDay(7),
  );
  await form.getByRole('button', { name: 'Save' }).tap();
  await expect(form).toBeHidden();
  expect(
    (await (await api('/budgets')).json()).budgets.filter(
      (b: { startsOn: string | null }) => b.startsOn,
    ).length,
  ).toBe(3);
});

test('ended temporary budgets move to History with what was saved', async () => {
  const shopping = await categoryId('Shopping');
  for (const days of [2, 3])
    await api('/budgets', {
      method: 'PUT',
      data: {
        categoryId: shopping,
        limit: 100_000 * days,
        startsOn: jakartaDay(40 + days * 5),
        days,
      },
    });
  // The server's clock can't move, so their dates move back instead: two runs that ended 10 and 5 days ago.
  const state = resolve(import.meta.dirname, '..', '.e2e-state');
  const shift = (from: number, to: number) =>
    `UPDATE budgets SET starts_on = date(starts_on, '${to - from} days'), ends_on = date(ends_on, '${to - from} days') WHERE category_id = '${shopping}' AND starts_on = '${jakartaDay(from)}';`;
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      state,
      '--command',
      shift(50, -12) + shift(55, -8),
    ],
    { cwd: resolve(import.meta.dirname, '..', 'apps/centient'), stdio: 'ignore' },
  );
  await api('/transactions', {
    method: 'POST',
    data: {
      type: 'EXPENSE',
      accountId: await accountId('Dailies'),
      categoryId: shopping,
      amount: 350_000,
      date: jakartaDay(-7),
    },
  });

  await page.getByRole('button', { name: 'Temporary budgets that ended' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Temporary budgets' });
  const rows = sheet.locator('li');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(`–${monthDay(jakartaDay(-6))}`);
  await expect(rows.nth(0)).toContainText('Rp350.000 of Rp300.000');
  await expect(rows.nth(0)).toContainText('Rp50.000 over');
  await expect(rows.nth(1)).toContainText(`–${monthDay(jakartaDay(-11))}`);
  await expect(rows.nth(1)).toContainText('Rp0 of Rp200.000');
  await expect(rows.nth(1)).toContainText('Rp200.000 saved');
  await page.keyboard.press('Escape');
});

test('the ? keycap opens the logging guide; Enter still asks to answer the card (v2 #10)', async () => {
  await tab('Home').tap();
  const box = page.getByRole('textbox', { name: 'What did you spend or receive?' });
  await box.fill('perpuluhan 50'); // several sizes fit, so the card asks
  await page.getByRole('button', { name: 'How to log' }).tap();
  const guide = page.getByRole('dialog', { name: 'How to log' });
  for (const rule of ['Amounts', 'Money in', 'Hokkien'])
    await expect(guide.getByText(rule, { exact: true })).toBeVisible();
  await expect(guide.getByText(/cenggo = Rp1\.500/)).toBeVisible(); // from the quickadd dictionary
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await box.press('Enter');
  await expect(page.getByText('Answer the question on the card first')).toBeVisible();
  await box.fill('');
});

test('a sum closed with = turns into its result, and dividing never splits (v2 #9)', async () => {
  await tab('Home').tap();
  const box = page.getByRole('textbox', { name: 'What did you spend or receive?' });
  await box.pressSequentially('Makan Dimsum 19k/3=', { delay: 20 });
  await expect(box).toHaveValue('Makan Dimsum 6.333');
  await expect(page.getByText(/split with/)).toHaveCount(0);
  // A typo in the sum: backspace, Cmd/Ctrl+Z, or the Undo key, brings the sum back without the =.
  await box.press('Backspace');
  await expect(box).toHaveValue('Makan Dimsum 19k/3');
  await box.pressSequentially('=', { delay: 20 });
  await expect(box).toHaveValue('Makan Dimsum 6.333');
  await box.press('ControlOrMeta+z');
  await expect(box).toHaveValue('Makan Dimsum 19k/3');
  await box.pressSequentially('=', { delay: 20 });
  await expect(box).toHaveValue('Makan Dimsum 6.333');
  await page.getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(box).toHaveValue('Makan Dimsum 19k/3');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await box.fill('');
  await box.pressSequentially('kopi 25rb+18rb=', { delay: 20 });
  await expect(box).toHaveValue('kopi 43.000');
  await box.fill('');
});

test('Home: total balance on All accounts, budget cards under it (v2 round 2, B1)', async () => {
  await tab('Home').tap();
  await showAll();
  await expect(page.getByRole('heading', { name: 'Your money' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Budget left' })).toBeVisible();
  await expect(page.getByText(/^Resets in \d+ days?$/)).toBeVisible();
  // One account: its own card only when a budget sits on one of its pockets.
  const main = await accountId('Main Account');
  await api('/budgets', {
    method: 'PUT',
    data: {
      categoryId: await categoryId('Shopping'),
      envelopeId: `${main}:main`,
      limit: 1_000_000,
    },
  });
  await page.reload();
  await tab('Money').tap();
  await pick('Main Account');
  await tab('Home').tap();
  const card = page.getByRole('region', { name: 'Budgets in Main Account' });
  await expect(card).toContainText('Shopping');
  // All accounts: the same budget has its own bar, named with its account.
  await showAll();
  await expect(page.getByRole('region', { name: 'Budget left' })).toContainText(
    'Shopping · Main Account',
  );
  await tab('Money').tap();
  await pick('Main Account');
  await tab('Home').tap();
  await expect(card).toContainText('/ Rp1jt');
  const { budgets } = await (await api('/budgets')).json();
  const made = budgets.find((b: { envelopeId: string | null }) => b.envelopeId === `${main}:main`);
  await api(`/budgets/${made.id}`, { method: 'DELETE' });
  await page.reload();
  await expect(card).toHaveCount(0);
});

test('each account stays on the pocket it last logged to, on All accounts too', async () => {
  await tab('Money').tap();
  await pick('Main Account');
  await tab('Home').tap();
  const pockets = page.getByRole('group', { name: 'Pocket in Main Account' });
  const rent = pockets.getByRole('button', { name: /^Rent/ });
  await rent.tap();
  const before = (await balances()).envelopes.find(e => e.name === 'Rent')!.balance;
  const box = page.getByRole('textbox', { name: 'What did you spend or receive?' });
  await box.fill('bensin 10rb');
  await box.press('Enter');
  await expect(page.getByText('Logged', { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await balances()).envelopes.find(e => e.name === 'Rent')!.balance)
    .toBe(before - 10_000);
  await expect(rent).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(rent).toHaveAttribute('aria-pressed', 'true');
  // Its row in the log says so, without repeating the account Home already shows.
  const row = page.locator('.entry-row', { hasText: 'Bensin' });
  await expect(row).toContainText('Rent');
  await expect(row).not.toContainText('Main Account');
  // All accounts: nothing to pick until a line says which account it goes to; then that account's pockets show, on
  // the last one used, and the card and the row name both.
  await showAll();
  await expect(row).toContainText('Main Account · Rent');
  await expect(pockets).toHaveCount(0);
  // A date makes the card's words longer; they must not push the pocket out of it.
  await box.fill('kopi 100rb main account kemarin');
  const where = page.getByRole('button', { name: 'Edit details' }).getByText('Main Account · Rent');
  await expect
    .poll(() =>
      where.evaluate(el => {
        // The card, clear of the tab bar. (Scrolling to the line itself would scroll it back into a card that cuts it.)
        el.closest('button')!.scrollIntoView({ block: 'center' });
        const { left, top, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left + 4, top + height / 2));
      }),
    )
    .toBe(true);
  await box.fill('parkir 5rb main account');
  await expect(rent).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Edit details' })).toContainText(
    'Main Account · Rent',
  );
  await box.press('Enter');
  await expect
    .poll(async () => (await balances()).envelopes.find(e => e.name === 'Rent')!.balance)
    .toBe(before - 15_000);
  await expect(pockets).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Pick an account' })).toBeHidden();
  const chip = page.getByRole('button', { name: /^Showing .*\. Change account$/ });
  await chip.tap();
  const main = page
    .getByRole('dialog', { name: 'Pick an account' })
    .getByRole('button', { name: /^Main Account/ });
  await main.focus();
  await main.press('Enter');
  await expect(page.getByRole('button', { name: /^Showing Main Account/ })).toBeVisible();
  await expect(rent).toHaveAttribute('aria-pressed', 'true'); // still, after a look at all accounts
});

test('a tap empties the log box, its cursor follows the typing, and the question comes back', async () => {
  await tab('Home').tap();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const box = page.getByRole('textbox', { name: 'What did you spend or receive?' });
  const inBox = page.locator('.log-ask');
  const cursor = page.locator('.log-ask .block-cursor');
  const example = page.getByText('Try: kopi 25rb gopay, grab 18k');
  await box.focus();
  await expect(inBox).toHaveText('');
  await expect(cursor).toHaveCount(1);
  await expect(example).toBeInViewport(); // the help is outside the box now
  await box.pressSequentially('kopi');
  await expect(inBox).toHaveText('kopi'); // the cursor's own copy, unseen, to stand after it
  await box.press('ArrowLeft');
  await expect(cursor).toHaveCount(0); // inside the words the phone's own caret shows
  // Up to the box's edge it is whole or not there at all (then the phone's caret shows).
  const line = 'makan siang bareng teman kantor';
  for (let n = 12; n <= line.length; n++) {
    await box.fill(line.slice(0, n));
    const cut = await inBox.evaluateAll(all =>
      all.map(
        o => o.lastElementChild!.getBoundingClientRect().right - o.getBoundingClientRect().right,
      ),
    );
    expect(Math.max(0, ...cut), line.slice(0, n)).toBeLessThan(1);
  }
  await expect(cursor).toHaveCount(0);
  await box.fill('');
  await box.blur();
  await expect(inBox).toHaveText('What did you spend?');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a tab: paid back, edited, extra owed, kept until a day, returned (v2 #6)', async () => {
  const saved = await api('/transactions', {
    method: 'POST',
    data: {
      type: 'EXPENSE',
      accountId: await accountId('Main Account'),
      categoryId: await categoryId('Food & Drink'),
      amount: 100_000,
      date: jakartaDay(),
      split: { people: 2, parties: [{ name: 'Sri', share: 50_000 }] },
    },
  });
  expect(saved.ok()).toBe(true);
  await page.reload();
  await tab('Money').tap();
  await pick('Sri');
  const pay = async (amount: string) => {
    await page.getByRole('button', { name: 'Paid back', exact: true }).tap();
    const sheet = page.getByRole('dialog', { name: 'Paid back' });
    await sheet.getByRole('combobox', { name: 'Into' }).selectOption({ label: 'Dailies' });
    await sheet.getByRole('textbox', { name: 'Sri paid' }).fill(amount);
    return sheet;
  };
  const dailies = await balance('Dailies');
  // Part of it.
  let sheet = await pay('20000');
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(sheet).toBeHidden();
  expect(await balance('Sri')).toBe(30_000);
  expect(await balance('Dailies')).toBe(dailies + 20_000);
  // A typo in it: fix it from the tab's Activity, in the same sheet.
  await page.getByRole('button', { name: 'Activity', exact: true }).tap();
  await page
    .getByRole('button', { name: /^Sri → Dailies/ })
    .first()
    .click();
  sheet = page.getByRole('dialog', { name: 'Paid back' });
  await sheet.getByRole('textbox', { name: 'Sri paid' }).fill('25000');
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(sheet).toBeHidden();
  expect(await balance('Sri')).toBe(25_000);
  expect(await balance('Dailies')).toBe(dailies + 25_000);
  // More than the tab owes: the extra stays theirs by default. On a slow phone the bills are still the ones from before
  // the edit when the sheet opens: Save waits for the new ones, or it would put too much on the bill and be refused.
  await tab('Money').tap();
  await pick('Sri');
  await page.route(/\/api\/accounts\/[^/]+\/bills/, async r => {
    await new Promise(done => setTimeout(done, 1_500));
    await r.continue();
  });
  sheet = await pay('30000');
  await expect(sheet.getByText('Rp5.000 extra')).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(sheet).toBeHidden();
  await page.unrouteAll({ behavior: 'wait' });
  expect(await balance('Sri')).toBe(-5_000);
  await expect(page.getByText('You owe Sri')).toBeVisible();
  // Return part of what I owe.
  await page.getByRole('button', { name: 'Returned', exact: true }).tap();
  const back = page.getByRole('dialog', { name: 'Return money' });
  await back.getByRole('combobox', { name: 'From' }).selectOption({ label: 'Dailies' });
  await back.getByRole('textbox', { name: 'Back to Sri' }).fill('2000');
  await back.getByRole('button', { name: 'Save' }).tap();
  await expect(back).toBeHidden();
  expect(await balance('Sri')).toBe(-3_000);
  // Home flags it; REVIEW opens that person on Money.
  await tab('Home').tap();
  await page.getByRole('button', { name: 'Review Sri', exact: true }).tap();
  await expect(page.getByText('You owe Sri')).toBeVisible();
  // Keep the rest for a week: Home's strip goes calm (KEPT, return by that day).
  await page.getByRole('button', { name: 'Kept', exact: true }).tap();
  const keep = page.getByRole('dialog', { name: "Keep Sri's money" });
  await keep.getByRole('button', { name: /^Return by,/ }).tap();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await keep.getByRole('button', { name: 'Save' }).tap();
  await expect(keep).toBeHidden();
  await tab('Home').tap();
  const strip = page.getByRole('region', { name: 'Money to give back' });
  await expect(strip).toContainText('KEPT');
  await expect(strip).toContainText('Return by');
  // Returned in full: the tab is square and the Kept day is cleared.
  await page.getByRole('button', { name: 'Review Sri', exact: true }).tap();
  await page.getByRole('button', { name: 'Returned', exact: true }).tap();
  const rest = page.getByRole('dialog', { name: 'Return money' });
  await rest.getByRole('combobox', { name: 'From' }).selectOption({ label: 'Dailies' });
  await rest.getByRole('button', { name: 'Save' }).tap();
  await expect(rest).toBeHidden();
  await expect.poll(() => balance('Sri')).toBe(0);
  expect((await accounts()).find(a => a.name === 'Sri')).toMatchObject({ kept_until: null });
  // Settled: the card goes, and Money moves to an everyday account.
  await expect(page.getByRole('button', { name: /^Sri,/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Update balance', exact: true })).toBeVisible();
});

test('a Paid back over two bills: divide with HP bars, people under each bill, delete asks (split paybacks)', async () => {
  const bill = async (merchant: string, date: string, share: number) =>
    (
      await (
        await api('/transactions', {
          method: 'POST',
          data: {
            type: 'EXPENSE',
            accountId: await accountId('Main Account'),
            categoryId: await categoryId('Food & Drink'),
            amount: share + 50_000,
            date,
            merchant,
            split: { people: 2, parties: [{ name: 'Tono', share }] },
          },
        })
      ).json()
    ).ids[0] as string;
  const kulkas = await bill('Kulkas', jakartaDay(-2), 150_000);
  await bill('Pizza', jakartaDay(-1), 100_000);
  await page.reload();
  await tab('Money').tap();
  await pick('Tono');
  await page.getByRole('button', { name: 'Paid back', exact: true }).tap();
  let sheet = page.getByRole('dialog', { name: 'Paid back' });
  // Starts where the bills were paid from (round 2, C): no picking needed.
  await expect(sheet.getByRole('combobox', { name: 'Into' })).toHaveValue(
    await accountId('Main Account'),
  );
  await sheet.getByRole('textbox', { name: 'Tono paid' }).fill('190000');
  await sheet.getByRole('button', { name: 'Next: divide over 2 bills' }).tap();
  // Oldest first: Kulkas full, Pizza 40.000; the pool is empty.
  sheet = page.getByRole('dialog', { name: /^Divide/ });
  await expect(sheet.getByRole('textbox', { name: 'Amount for Kulkas' })).toHaveValue('150.000');
  await expect(sheet.getByRole('textbox', { name: 'Amount for Pizza' })).toHaveValue('40.000');
  await showsWholeSums(sheet.getByRole('textbox', { name: 'Amount for Kulkas' }));
  // Moving money off Kulkas leaves it in the pool and blocks Save until placed.
  await sheet.getByRole('textbox', { name: 'Amount for Kulkas' }).fill('100000');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByRole('textbox', { name: 'Amount for Kulkas' }).fill('150000');
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(sheet).toBeHidden();
  expect(await balance('Tono')).toBe(60_000);
  // Home on Main Account: each bill lists Tono with a chip; the Paid back sits under its bills, not on its own row.
  await tab('Home').tap();
  await page.getByRole('button', { name: /^Showing .*\. Change account$/ }).tap();
  const main = page
    .getByRole('dialog', { name: 'Pick an account' })
    .getByRole('button', { name: /^Main Account/ });
  await main.focus();
  await main.press('Enter');
  // Home shows the last 7; the older bill is behind See all, which keeps the account.
  await page.getByRole('button', { name: 'See all' }).tap();
  const all = page.getByRole('dialog', { name: 'All activity' });
  await expect(all.getByRole('button', { name: /^Kulkas/ })).toBeVisible();
  await expect(all.getByText('PAID').first()).toBeVisible();
  await expect(all.getByText(/OWES\s*Rp60\.000/)).toBeVisible();
  // You are on each bill too: your part, spent from Main Account (round 2, D).
  await expect(all.getByText('Me · Main Account').first()).toBeVisible();
  await expect(all.getByText(/SPENT\s*Rp50\.000/).first()).toBeVisible();
  await expect(all.getByRole('button', { name: /^Tono → Main Account/ })).toHaveCount(0);
  // Deleting Kulkas asks what happened to the money; Never received takes only its part off.
  await all.getByRole('button', { name: 'Delete Kulkas' }).focus();
  await all.getByRole('button', { name: 'Delete Kulkas' }).click();
  const ask = page.getByRole('dialog', { name: /Delete Kulkas/ });
  await ask.getByRole('button', { name: 'NEVER RECEIVED' }).click();
  await expect(ask).toBeHidden();
  // The delete is sent when the Undo toast ends.
  await expect
    .poll(
      async () =>
        (await (await api('/entries?limit=50')).json()).items.some(
          (e: { id: string }) => e.id === kulkas,
        ),
      {
        timeout: 10_000,
      },
    )
    .toBe(false);
  expect(await balance('Tono')).toBe(60_000);
  expect(await balance('Main Account')).toBeGreaterThan(0);
});
