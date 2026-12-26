// End to end: projects (slice-earnings). Add a project already running, ask money back, PAID with a top up, take
// the payout back, a past round for the record, Home's PAYOUTS box per account, and delete with the money going back. Projects
// stay out of Home's total and the Money hand. Skips the first run through the API and resets at the end. The
// server's clock is real, so dates are relative to today.
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

let page: Page;
let main: string;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.request.patch('/api/workspace', { data: { onboarded: true } });
  const cat = await (await page.request.get('/api/catalog')).json();
  main = cat.accounts.find((a: { name: string }) => a.name === 'Main Account').id;
  await page.request.post(`/api/accounts/${main}/balance`, { data: { actual: 20_000_000 } });
});
test.afterAll(async () => {
  await page.request.post('/api/workspace/reset');
  await page.close();
});

const tab = (name: string) => page.getByRole('button', { name, exact: true });
const sheet = (name: string) => page.getByRole('dialog', { name });
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10);
const balances = async () =>
  Object.fromEntries(
    (
      (await (await page.request.get('/api/balances')).json()).accounts as {
        name: string;
        balance: number;
      }[]
    ).map(a => [a.name, a.balance]),
  );
/** A saved balance once the phone has sent what waits (sheets queue their save, models/outbox). */
const settled = (name: string) => expect.poll(async () => (await balances())[name]);
const card = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) });

test('add a project already running: no transfer, kept off Home and Money', async () => {
  await page.goto('/');
  await tab('Projects').tap();
  await expect(page.getByText('No projects yet.')).toBeVisible();
  await page.getByRole('button', { name: '+ New project' }).tap();

  const form = sheet('New project');
  await form.getByRole('button', { name: /ALREADY RUNNING/ }).tap();
  // Back to the first question and in again; the name is ready, the amount is not.
  await form.getByRole('button', { name: 'Back' }).tap();
  await form.getByRole('button', { name: /ALREADY RUNNING/ }).tap();
  await expect(form.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
    'placeholder',
    'Project 1',
  );
  await expect(form.getByRole('button', { name: 'Enter the amount' })).toBeDisabled();
  await form.getByRole('textbox', { name: 'Money in it now' }).fill('5000000');
  await expect(form.getByRole('button', { name: 'Pick the share %' })).toBeDisabled();
  await form.getByRole('radio', { name: '5%' }).tap();
  await expect(form.getByRole('combobox', { name: 'Pays into' })).toHaveValue(main);
  await expect(form.getByRole('combobox', { name: 'Money from' })).toHaveCount(0);
  await expect(form.getByText('+Rp250.000')).toBeVisible();
  await form.getByRole('button', { name: 'ADD PROJECT' }).tap();
  await expect(form).toBeHidden();

  await expect(page.getByText('Rp5.000.000').first()).toBeVisible();
  await expect(card('Project 1')).toContainText('14 DAYS LEFT');
  await expect(card('Project 1')).toContainText('+Rp250.000');
  // Already running = an opening balance on the project; Main Account untouched, Home's total too.
  await expect(page.getByText('⏳ Waiting')).toHaveCount(0);
  await settled('Project 1').toBe(5_000_000);
  expect((await balances())['Main Account']).toBe(20_000_000);
  await tab('Home').tap();
  await expect(page.getByRole('region', { name: 'Your money' })).toContainText('Rp20.000.000');
  await tab('Money').tap();
  await expect(page.getByText('Project 1')).toHaveCount(0);
});

test('withdraw half: REQUESTED stamp and what stays vs comes back', async () => {
  await tab('Projects').tap();
  await card('Project 1').tap();
  await page.getByRole('button', { name: 'WITHDRAW' }).tap();
  const w = sheet('Withdraw');
  await w.getByRole('radio', { name: 'Half' }).tap();
  await w.getByRole('button', { name: 'REQUEST Rp2.500.000' }).tap();
  await expect(w).toBeHidden();
  const screen = page.getByRole('main');
  await expect(screen.getByText('Requested')).toBeVisible();
  await expect(screen.getByText('Rp2.500.000 stays')).toBeVisible();
});

test('PAID with the withdraw paid out and a top up for the next round', async () => {
  await page.getByRole('button', { name: 'PAID EARLY', exact: true }).tap();
  const paid = sheet('Paid early · Round 1');
  await expect(paid.getByRole('textbox', { name: 'Share received' })).toHaveValue('250.000');
  await expect(paid.getByText('② NEXT ROUND')).toBeVisible();
  await expect(paid.getByText('TOTAL')).toBeVisible();
  // ③ share 250.000 + withdraw 2.500.000.
  await expect(paid.getByText('2.750.000')).toBeVisible();
  await paid.getByRole('radio', { name: '+1jt' }).tap();
  await expect(paid.getByText('NEW AMOUNT')).toBeVisible();
  await expect(paid.getByText('3.500.000')).toBeVisible();
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(paid).toBeHidden();

  await settled('Main Account').toBe(20_000_000 + 250_000 + 2_500_000 - 1_000_000);
  expect((await balances())['Project 1']).toBe(3_500_000);
  const screen = page.getByRole('main');
  await expect(screen.getByText('Requested')).toHaveCount(0);
  await expect(screen.getByText('~+Rp175.000').first()).toBeVisible();
  await expect(screen.getByText(/withdrew Rp2\.500\.000/)).toBeVisible();
  await expect(screen.getByText('+Rp250.000').first()).toBeVisible();
});

test('take back the last payout', async () => {
  await page.getByRole('button', { name: 'Take back the last payout' }).tap();
  await page.getByRole('button', { name: 'TAKE BACK', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Take back the last payout' })).toHaveCount(0);
  await settled('Main Account').toBe(20_000_000);
  expect((await balances())['Project 1']).toBe(5_000_000);
  // The ask is back on the open round.
  await expect(page.getByRole('main').getByText('Requested')).toBeVisible();

  // Paying the same round again is a new save (its own ticket), not a refused repeat.
  await page.getByRole('button', { name: 'PAID EARLY', exact: true }).tap();
  const again = sheet('Paid early · Round 1');
  await again.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(again).toBeHidden();
  await settled('Project 1').toBe(2_500_000);
});

test('edit terms: a new % re-prices this round', async () => {
  await page.getByRole('button', { name: 'Edit terms ›' }).tap();
  const e = sheet('Edit project');
  // Typing 4 on the way to 4.5 stays in the field, it does not jump to the 4% chip.
  const own = e.getByRole('textbox', { name: 'Share each round, other' });
  await own.pressSequentially('4.5');
  await expect(own).toHaveValue('4.5');
  // No signal: it says so, and the sheet keeps what was typed.
  await page.context().setOffline(true);
  await e.getByRole('button', { name: 'SAVE' }).tap();
  await expect(page.getByText('Not saved. No connection. Try again in a moment.')).toBeVisible();
  await expect(own).toHaveValue('4.5');
  await page.context().setOffline(false);
  // It says it is saving until the server answers, then that it is saved.
  let answer = () => {};
  const held = new Promise<void>(r => (answer = r));
  await page.route('**/api/projects/*', async r => {
    await held;
    await r.continue();
  });
  // A sheet that a save closes drops back down, like one closed with its × (all sheets: ui/night/NightSheet).
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.fx-out-rise')) document.body.dataset.dropped = 'yes';
    }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['class'] });
  });
  await e.getByRole('button', { name: 'TRY AGAIN' }).tap();
  await expect(e.getByRole('button', { name: 'SAVING…' })).toBeDisabled();
  answer();
  await expect(e).toBeHidden();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-dropped', 'yes');
  await expect(page.locator('.n-modal')).toHaveCount(0);
  await page.unroute('**/api/projects/*');
  // Round 2 holds 2.5jt: 4.5% = 112.500.
  await expect(page.getByRole('main').getByText('4.5% every 14 days')).toBeVisible();
  await expect(page.getByRole('main').getByText('+Rp112.500').first()).toBeVisible();
});

test('a past round is history only: totals see it, balances do not', async () => {
  const before = (await balances())['Main Account'];
  await page.getByRole('button', { name: '+ Add past round' }).tap();
  const h = sheet('Add past round');
  // The two days stay one 14-day round apart, whichever is picked.
  const day = (label: string) => h.getByRole('button', { name: new RegExp(`^${label}, `) });
  const pick = async (label: string, d: string) => {
    await day(label).tap();
    const cal = h.getByRole('group', { name: `${label} calendar` });
    while (!(await cal.locator(`[data-date="${d}"]`).count()))
      await cal.getByRole('button', { name: 'Previous month' }).tap();
    await cal.locator(`[data-date="${d}"]`).tap();
  };
  await expect(day('Started')).toHaveAttribute('data-value', daysAgo(14));
  await expect(day('Paid on')).toHaveAttribute('data-value', today);
  await pick('Paid on', daysAgo(1));
  await expect(day('Started')).toHaveAttribute('data-value', daysAgo(15));
  await pick('Started', daysAgo(20));
  await expect(day('Paid on')).toHaveAttribute('data-value', daysAgo(6));
  await h.getByRole('textbox', { name: 'Share' }).fill('240000');
  await h.getByRole('button', { name: 'ADD ROUND' }).tap();
  await expect(h).toBeHidden();
  await expect(page.getByRole('button', { name: /Remove round 1/ })).toBeVisible();
  await expect(page.getByText('Rp490.000').first()).toBeVisible(); // EARNED: 250.000 + 240.000
  expect((await balances())['Main Account']).toBe(before);
  // Removing it asks first.
  await page.getByRole('button', { name: /Remove round 1/ }).tap();
  await page.getByRole('button', { name: 'REMOVE', exact: true }).tap();
  await expect(page.getByRole('button', { name: /Remove round 1/ })).toHaveCount(0);
});

test("Home's PAYOUTS box: the average month of the projects that pay into the account shown", async () => {
  const cat = await (await page.request.get('/api/catalog')).json();
  const dailies = cat.accounts.find((a: { name: string }) => a.name === 'Dailies').id;
  const r = await page.request.post('/api/projects', {
    data: {
      name: 'Project 2',
      amount: 4_000_000,
      ratePct: 4,
      roundDays: 14,
      mode: 'RECURRING',
      paysIntoId: dailies,
      startedOn: daysAgo(16),
    },
  });
  expect(r.ok()).toBe(true);
  await page.goto('/');
  const box = page.getByRole('button', { name: /^Payouts/ });
  const show = async (account: RegExp) => {
    await page.getByRole('button', { name: /^Showing .*\. Change account$/ }).tap();
    const pick = sheet('Pick an account');
    const one = pick.getByRole('button', { name: account });
    await one.focus();
    await one.press('Enter');
    await expect(pick).toBeHidden();
  };
  // All accounts: Project 1 pays into Main Account, Project 2 into Dailies.
  await expect(box).toContainText('From 2 projects, on average');
  await show(/^Dailies/);
  await expect(box).toContainText('Payouts into Dailies');
  await expect(box).toContainText('~+Rp347.600 a month'); // 160.000 every 14 days
  await expect(box).toContainText('From 1 project, on average');
  // Nothing pays into Miscs: no box.
  await show(/^Miscs/);
  await expect(box).toHaveCount(0);
  await show(/^All accounts/);
  await box.tap();
  await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
  await expect(card('Project 2')).toContainText('2 DAYS LATE');
});

test('offline: PAID and a new project show at once and are sent when the signal is back', async () => {
  await tab('Projects').tap();
  await page.context().setOffline(true);
  await card('Project 2').tap();
  await page.getByRole('button', { name: 'PAID', exact: true }).tap();
  const paid = sheet('Paid · Round 1');
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await expect(paid).toBeHidden();
  // Shown at once: the next round, marked waiting; take back waits for the server.
  await expect(page.getByText('⏳ Waiting').first()).toBeVisible();
  await expect(page.getByRole('main').getByText('Round 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take back the last payout' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Back to Projects' }).tap();
  await page.getByRole('button', { name: '+ New project' }).tap();
  const form = sheet('New project');
  await form.getByRole('button', { name: /ALREADY RUNNING/ }).tap();
  // No name typed: two projects so far, so this is Project 3.
  await form.getByRole('textbox', { name: 'Money in it now' }).fill('4500000');
  await form.getByRole('radio', { name: '3%' }).tap();
  await form.getByRole('button', { name: 'ADD PROJECT' }).tap();
  await expect(card('Project 3')).toContainText('⏳ Waiting');

  await page.context().setOffline(false);
  await expect(page.getByText('⏳ Waiting')).toHaveCount(0, { timeout: 15_000 });
  await settled('Project 3').toBe(4_500_000);
  const list = await (await page.request.get('/api/projects')).json();
  const p2 = list.items.find((p: { name: string }) => p.name === 'Project 2');
  expect(p2.current.no).toBe(2);
});

test('delete one already running: asks where its money goes, the number is free again', async () => {
  const before = (await balances())['Main Account'];
  await card('Project 3').tap();
  await page.getByRole('button', { name: 'Delete project' }).tap();
  const ask = sheet('Delete Project 3?');
  await expect(ask.getByRole('button', { name: 'PICK ONE' })).toBeDisabled();
  await ask.getByRole('radio', { name: /^Main Account/ }).tap();
  await expect(ask.getByRole('radio', { name: /^Main Account/ })).toContainText('→');
  await ask.getByRole('button', { name: 'DELETE' }).tap();
  await expect(ask).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
  await expect(card('Project 3')).toHaveCount(0);
  await settled('Main Account').toBe(before + 4_500_000);
});

test('new money leaves the account picked, and a delete puts it back there without asking', async () => {
  const before = (await balances())['Main Account'];
  await page.getByRole('button', { name: '+ New project' }).tap();
  const form = sheet('New project');
  await form.getByRole('button', { name: /NEW MONEY/ }).tap();
  await form.getByRole('combobox', { name: 'Money from' }).selectOption(main);
  // The account counts down while the amount is typed.
  const left = (n: number) =>
    form.getByText(`Rp${n.toLocaleString('id-ID')}`, { exact: true }).first();
  await form.getByRole('textbox', { name: 'How much' }).fill('1000');
  await expect(left(before - 1_000)).toBeVisible();
  // The keyboard types numbers only: letters and symbols never land, in the amount and in the typed chips.
  const type = async (name: string, keys: string, shows: string) => {
    const box = form.getByRole('textbox', { name });
    await box.fill('');
    await box.pressSequentially(keys);
    await expect(box).toHaveValue(shows);
  };
  await type('Share each round, other', '-3a,7.,5%', '3,75');
  await type('Days in a round, other', '1x0.', '10');
  await type('How much', 'Rp1+0a00.0-0*0e', '1.000.000');
  await expect(left(before - 1_000_000)).toBeVisible();
  await form.getByRole('radio', { name: '4%' }).tap();
  await form.getByRole('button', { name: 'ADD PROJECT' }).tap();
  await expect(page.getByText('⏳ Waiting')).toHaveCount(0);
  await settled('Main Account').toBe(before - 1_000_000);

  await card('Project 3').tap();
  await page.getByRole('button', { name: 'Delete project' }).tap();
  const ask = sheet('Delete Project 3?');
  await expect(ask.getByText('Goes back to')).toBeVisible();
  await expect(ask.getByRole('radio')).toHaveCount(0);
  await ask.getByRole('button', { name: 'DELETE' }).tap();
  await expect(ask).toBeHidden();
  await settled('Main Account').toBe(before);
  // The log keeps both moves, named even though the project is gone.
  await tab('Home').tap();
  await page.getByText('Deleted project → Main Account').first().tap();
  // Read only: the account it left is gone, so there is nothing to pick.
  const row = sheet('Deleted project → Main Account');
  await expect(row.getByText('Project 3 deleted')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Close' }).tap();
  // Nor by swiping it: deleting this row would take the money out of Main Account again.
  await expect(
    page.getByRole('button', { name: 'Delete Deleted project → Main Account' }),
  ).toHaveCount(0);
});

test('end one early with everything back; its earnings outlive it, past rounds too', async () => {
  const before = (await balances())['Main Account'];
  const inAll = async () =>
    Number((await page.getByText(/ in all$/).textContent())!.replace(/\D/g, ''));
  await tab('Projects').tap();
  const earned = await inAll();
  await page.getByRole('button', { name: '+ New project' }).tap();
  const form = sheet('New project');
  await form.getByRole('button', { name: /NEW MONEY/ }).tap();
  await form.getByRole('combobox', { name: 'Money from' }).selectOption(main);
  await form.getByRole('textbox', { name: 'How much' }).fill('1000000');
  await form.getByRole('radio', { name: '4%' }).tap();
  await form.getByRole('button', { name: 'ADD PROJECT' }).tap();
  await settled('Main Account').toBe(before - 1_000_000);
  await expect(page.getByText('⏳ Waiting')).toHaveCount(0);

  await card('Project 3').tap();
  await page.getByRole('button', { name: '+ Add past round' }).tap();
  const h = sheet('Add past round');
  await h.getByRole('textbox', { name: 'Share' }).fill('30000');
  await h.getByRole('button', { name: 'ADD ROUND' }).tap();
  await expect(h).toBeHidden();

  await page.getByRole('button', { name: 'PAID EARLY', exact: true }).tap();
  const paid = sheet('Paid early · Round 2');
  await expect(paid.getByText(/14 days early/)).toBeVisible();
  await paid.getByRole('radio', { name: 'All back' }).tap();
  await expect(paid.getByText('② CLOSES')).toBeVisible();
  await expect(paid.getByText('1.040.000')).toBeVisible();
  await paid.getByRole('button', { name: 'PAID', exact: true }).tap();
  await settled('Main Account').toBe(before + 40_000);
  await expect(page.getByText('⏳ Waiting')).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete project' }).tap();
  const ask = sheet('Delete Project 3?');
  await expect(ask.getByText(/You keep the Rp70\.000 it earned in 2 rounds/)).toBeVisible();
  await ask.getByRole('button', { name: 'DELETE' }).tap();
  await expect(ask).toBeHidden();
  await expect.poll(inAll).toBe(earned + 70_000);
  expect((await balances())['Main Account']).toBe(before + 40_000);
});
