// A workspace that has used everything, for the tests of what a delete leaves behind (purge, deletes).
import { world } from './world';

export const NOW = Date.parse('2026-11-13T03:00:00Z');

/** A person with a bit of everything the app can hold. */
export async function filled(w: ReturnType<typeof world>, email: string) {
  let { userId, workspaceId: ws } = await w.repos.workspaces.ensure(email);
  // A reset leaves the first workspace behind (flagged); deleting the account must take it too.
  await w
    .svc(ws, { id: userId, email })
    .accounts.create({ name: 'Old', kind: 'BANK', openingBalance: 1 });
  await w.svc(ws, { id: userId, email }).workspace.reset();
  ({ workspaceId: ws } = await w.repos.workspaces.ensure(email));
  const svc = () => w.svc(ws, { id: userId, email });
  const cat = (name: string) =>
    w.repos.categories.list(ws).then(cs => cs.find(c => c.name === name)!.id);
  const food = await cat('Food & Drink');
  const bca = await svc().accounts.create({ name: 'BCA', kind: 'BANK', openingBalance: 5_000_000 });
  const card = await svc().accounts.create({
    name: 'Card',
    kind: 'CREDIT_CARD',
    creditLimit: 20_000_000,
    statementDay: 20,
    dueDay: 5,
  });
  await svc().accounts.update(bca.id, { name: 'BCA Utama' });
  const pocket = await svc().pockets.create({ accountId: bca.id, name: 'Jajan', kind: 'SPENDING' });
  await svc().budgets.set({ categoryId: food, envelopeId: pocket.id, limit: 1_000_000 });
  const [bill] = await svc().ledger.record([
    {
      type: 'EXPENSE',
      accountId: bca.id,
      categoryId: food,
      amount: 90_000,
      date: '2026-11-12',
      merchant: 'Warung',
      split: { people: 3, parties: [{ name: 'Andi', share: 30_000 }, { share: 30_000 }] },
    },
  ]);
  await svc().ledger.setIcon(bill, { icon: '🍜', forMerchant: true });
  await w.repos.tickets.answer(ws, 'ticket-1', 'POST /api/transactions x', 201, null);
  await svc().quickadd.save([
    {
      command: {
        type: 'EXPENSE',
        accountId: bca.id,
        categoryId: food,
        amount: 25_000,
        date: '2026-11-12',
        merchant: 'kopi senja',
      },
      rawMerchant: 'ks',
      suggestedMerchant: 'ks',
    },
  ]);
  const plan = await svc().installments.create({
    accountId: card.id,
    name: 'Phone',
    amountPerInstallment: 500_000,
    installments: 3,
    paidCount: 0,
    myShare: 250_000,
    others: [{ name: 'Budi', share: 250_000 }],
    alreadyInBalance: false,
    categoryId: await cat('Shopping'),
  });
  await svc().installments.markPaid(plan.id, 1, 1, {});
  // A spend on an older bill: interest is never typed on a card's first bill.
  await svc().ledger.record([
    { type: 'EXPENSE', accountId: card.id, categoryId: food, amount: 10_000, date: '2026-09-10' },
  ]);
  await svc().recurring.logInterest(card.id, { amount: 5_000, from: { planId: plan.id } });
  const closedOn = (await svc().recurring.list()).cards.find(c => c.accountId === card.id)!.cutOff;
  await svc().recurring.setStatement(card.id, { closedOn, total: 15_000, minimum: 5_000 });
  // An interest line the daily job posted (it posts at a closing; here written straight in).
  await w.repos.batch([w.repos.installments.interestInsert(ws, plan.id, 1, bill)]);
  await svc().installments.attachProof(plan.id, 1, 1, {
    name: 'proof.png',
    type: 'image/png',
    bytes: new Uint8Array([1, 2, 3]).buffer,
  });
  // A project with a withdraw asked and a past round (slice-earnings).
  const project = await svc().projects.create({
    name: 'Project 1',
    amount: 1_000_000,
    ratePct: 5,
    roundDays: 14,
    mode: 'RECURRING',
    paysIntoId: bca.id,
    startedOn: '2026-11-10',
  });
  await svc().projects.addHistory(project, {
    startsOn: '2026-10-27',
    paidOn: '2026-11-10',
    share: 50_000,
  });
  await svc().projects.withdraw(project, { amount: 500_000 });
  const netflix = await svc().recurring.create({
    name: 'Netflix',
    accountId: bca.id,
    categoryId: await cat('Fun'),
    amount: 120_000,
    everyMonths: 1,
    nextDue: '2026-11-20',
  });
  await svc().recurring.paid(netflix, {});
  await svc().recurring.hide('gym');
  await svc().inbox.importRows([{ date: '2026-11-10', amount: -5_000, accountId: bca.id }]);
  await svc().phone.connect();
  await svc().inbox.saveApp('GoPay', bca.id);
  await svc().inbox.banner({ text: 'Diskon Rp50.000 buat kamu!' }); // no payment: kept as skipped
  await w.repos.lock.addPasskey(userId, { id: `cred-${email}`, public_key: 'AAAA', counter: 0 });
  await w.repos.push.save(userId, {
    endpoint: `https://web.push.apple.com/${email}`,
    p256dh: 'k',
    auth: 'a',
  });
  await w.repos.lock.setChallenge(userId, 'c', new Date(NOW + 1000).toISOString());
  await w.repos.lock.startSession(
    userId,
    new Date(NOW).toISOString(),
    new Date(NOW + 1000).toISOString(),
  );
  return {
    userId,
    ws,
    svc,
    cat,
    bca: bca.id,
    card: card.id,
    pocket: pocket.id,
    project,
    plan: plan.id,
  };
}
