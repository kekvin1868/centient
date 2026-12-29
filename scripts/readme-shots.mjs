// `node scripts/readme-shots.mjs`: retakes every screenshot in the README (docs/screenshots/*.webp) after a UI change.
// Runs the real app on its own port with a throwaway database and made-up data, at iPhone size in WebKit. Your dev
// data is never touched. Needs `cwebp` (brew install webp).
import { devices, webkit } from '@playwright/test';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const app = join(root, 'apps/centient');
const state = join(root, '.e2e-state/shots');
const out = join(root, 'docs/screenshots');
const port = 8794;
const base = `http://localhost:${port}`;

const day = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

rmSync(state, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execSync(`npx wrangler d1 migrations apply DB --local --persist-to "${state}"`, {
  cwd: app,
  stdio: ['ignore', 'ignore', 'inherit'],
});
// `detached`: npx starts vite as a child of its own, so the whole group is stopped at the end.
const server = spawn('npx', ['vite', 'dev'], {
  cwd: app,
  env: { ...process.env, PORT: String(port), CENTIENT_STATE: state },
  stdio: 'ignore',
  detached: true,
});

const api = async (method, path, body, headers = {}) => {
  const r = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.json();
};

/** Two months of an ordinary life. */
async function seed() {
  await api('PATCH', '/workspace', { onboarded: true, cycle_start_day: 1 });
  let cat = await api('GET', '/catalog');
  const account = name => cat.accounts.find(a => a.name === name).id;
  const category = name => cat.categories.find(c => c.name === name).id;
  const [bca, ovo, cash] = ['Main Account', 'Dailies', 'Miscs'].map(account);
  await api('PATCH', `/accounts/${bca}`, { name: 'BCA' });
  await api('PATCH', `/accounts/${ovo}`, { name: 'OVO' });
  await api('PATCH', `/accounts/${cash}`, { name: 'Cash', kind: 'CASH' });
  await api('PUT', '/inbox/apps', { app: 'myBCA', accountId: bca });
  await api('PUT', '/inbox/apps', { app: 'OVO', accountId: ovo });
  await api('POST', `/accounts/${bca}/balance`, { actual: 9_000_000 });
  await api('POST', `/accounts/${ovo}/balance`, { actual: 600_000 });
  await api('POST', `/accounts/${cash}/balance`, { actual: 350_000 });
  await api('POST', '/accounts', {
    name: 'Credit card',
    kind: 'CREDIT_CARD',
    creditLimit: 10_000_000,
    statementDay: 5,
    dueDay: 20,
    openingBalance: -1_250_000,
    billedBalance: 800_000,
  });

  const goal = await api('POST', '/envelopes', {
    accountId: bca,
    name: 'Holiday',
    kind: 'GOAL',
    targetAmount: 6_000_000,
  });
  cat = await api('GET', '/catalog');
  const spend = (accountId, name, merchant, amount, ago) => ({
    type: 'EXPENSE',
    accountId,
    categoryId: category(name),
    merchant,
    amount,
    date: day(-ago),
  });
  const commands = [];
  for (const month of [0, 30]) {
    commands.push(
      { ...spend(bca, 'Salary', 'Salary', 9_500_000, month + 20), type: 'INCOME' },
      spend(bca, 'Home & Bills', 'Rent', 2_500_000, month + 19),
      spend(ovo, 'Food & Drink', 'Kopi Senja', 28_000, month + 1),
      spend(ovo, 'Food & Drink', 'Warteg Bahari', 24_000, month + 2),
      spend(bca, 'Shopping', 'Supermarket', 412_000 + month * 3000, month + 5),
      spend(ovo, 'Transport', 'Ride home', 36_000, month + 6),
      spend(bca, 'Food & Drink', 'Dinner with Andi', 185_000, month + 8),
      spend(bca, 'Fun', 'Cinema', 110_000, month + 11),
      spend(bca, 'Health', 'Pharmacy', 96_000 + month * 1000, month + 13),
    );
  }
  commands.push({
    type: 'ALLOCATE',
    fromEnvelopeId: cat.envelopes.find(e => e.account_id === bca && e.id !== goal.id).id,
    toEnvelopeId: goal.id,
    amount: 2_400_000,
    date: day(-3),
  });
  await api('POST', '/transactions', { commands });

  for (const [name, limit] of [
    ['Food & Drink', 1_500_000],
    ['Shopping', 1_000_000],
    ['Transport', 400_000],
  ])
    await api('PUT', '/budgets', { categoryId: category(name), limit });
  for (const [name, amount, inDays, cat] of [
    ['Netflix', 120_000, 2, 'Fun'],
    ['Internet', 375_000, 4, 'Home & Bills'],
  ])
    await api('POST', '/recurring', {
      name,
      accountId: bca,
      categoryId: category(cat),
      amount,
      everyMonths: 1,
      nextDue: day(inDays),
    });
  for (const [name, amount, ratePct, ago] of [
    ['Catering', 5_000_000, 5, 9],
    ['Printing shop', 3_000_000, 4, 3],
  ])
    await api('POST', '/projects', {
      name,
      amount,
      fromAccountId: null,
      ratePct,
      roundDays: 14,
      mode: 'RECURRING',
      paysIntoId: bca,
      startedOn: day(-ago),
    });
}

/** Payments caught by a connected iPhone: the sentences myBCA and OVO really post (src/domain/banner.ts). */
async function catchPayments() {
  const { key } = await api('POST', '/phone/connect');
  for (const text of [
    'You spent IDR 52,000.00 at Kopi Senja.',
    'Yay, pembayaran sebesar Rp24.000 di Warteg Bahari telah berhasil',
    'You spent IDR 200,000.00 at Account Transfer.',
    'Top up sebesar Rp200.000 melalui Bank BCA, telah berhasil',
    'Rp1.000 telah dipotong dari OVO Cash untuk biaya top up dari Bank BCA',
  ])
    await api('POST', '/inbox/banner', { text }, { 'X-Centient-Key': key });
}

try {
  for (
    let i = 0;
    !(await fetch(`${base}/api/me`)
      .then(r => r.ok)
      .catch(() => false));
    i++
  ) {
    if (i > 120) throw new Error('the app did not start');
    await new Promise(r => setTimeout(r, 500));
  }
  const browser = await webkit.launch();
  const page = await browser.newPage({
    ...devices['iPhone 13'],
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    timezoneId: 'Asia/Jakarta',
  });
  const shot = async name => {
    await page.waitForTimeout(1500); // counting numbers and fonts come to rest
    const png = join(state, `${name}.png`);
    await page.screenshot({ path: png });
    execFileSync('cwebp', ['-quiet', '-q', '82', png, '-o', join(out, `${name}.webp`)]);
    console.log(`✓ ${name}`);
  };
  const tab = name => page.getByRole('button', { name, exact: true }).tap();
  const menu = async name => {
    await tab('Menu');
    await page.getByRole('option', { name }).tap();
  };
  const home = async () => {
    await page.goto(base);
    await page.getByRole('region', { name: 'Your money' }).waitFor({ timeout: 60_000 });
  };

  await seed();

  // Connect iPhone, on a phone that never was. The server answers "Not ready yet" until the owner sets
  // SHORTCUT_LINK, so the answer gets a link here. The setup code stays folded away in every step.
  await page.route('**/api/phone/connect', async route => {
    const response = await route.fetch();
    const json = { ...(await response.json()), shortcutLink: 'https://www.icloud.com/shortcuts/' };
    await route.fulfill({ response, json });
  });
  await home();
  await menu('Settings');
  await page.getByRole('button', { name: 'Connect iPhone' }).tap();
  const connect = page.getByRole('dialog', { name: 'Connect iPhone' });
  for (const n of [1, 2, 3]) {
    await shot(`connect-${n}`);
    if (n < 3) await connect.getByRole('button', { name: /Next/ }).tap();
  }

  await catchPayments();
  await home();
  await menu('Settings');
  const title = page.getByText('Auto-log payments', { exact: true });
  await title.evaluate(e => window.scrollBy(0, e.getBoundingClientRect().top - 60));
  await shot('auto-log');

  await home();
  await shot('home');
  await page.getByLabel('What did you spend or receive?').fill('kopi 25rb, parkir 5rb');
  await shot('quick-add');
  await home();
  await page.getByRole('button', { name: /^Inbox,/ }).tap();
  await shot('inbox');
  await page.getByRole('button', { name: /^Yes, move/ }).scrollIntoViewIfNeeded();
  await shot('top-up');

  for (const name of ['Money', 'Bills', 'Projects']) {
    await home();
    await tab(name);
    await shot(name.toLowerCase());
  }
  await tab('Menu');
  await shot('menu');
  await menu(/^Insights/);
  await shot('insights');
  await browser.close();
} finally {
  process.kill(-server.pid);
}
