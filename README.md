<h1 align="center"><img src="apps/centient/client/public/icons/og-image-1200x630.png" alt="Centient" width="480"></h1>

Centient is a private money tracker you install on your phone's Home Screen. It shows what you have, what is left to spend, and what is coming up.

**Connect your iPhone first.** That is what turns Centient from a notebook you have to fill in into a tracker that fills itself in: you pay with your bank or e-wallet app, and the payment is already waiting in Centient.

## Connect your iPhone: the key to Centient

<p align="center">
  <img src="docs/screenshots/auto-log.webp" width="250" alt="Settings with myBCA and OVO each set to an account, and an iPhone connected just now">
  <img src="docs/screenshots/inbox.webp" width="250" alt="The Inbox with a myBCA and an OVO payment waiting, each with Add, Edit and Dismiss">
  <img src="docs/screenshots/top-up.webp" width="250" alt="A top-up from BCA to OVO shown as one card: a move, not spending">
</p>

```
You pay  ──►  the app shows      ──►  your iPhone passes  ──►  it waits in your  ──►  you tap Add
              its notification        it to Centient            Centient Inbox
```

Every number in Centient comes from your entries. A payment you forget to type makes your balance, your budgets and your Insights wrong. The connection closes that gap.

### What it unlocks

|                     | Without the connection                    | Connected                                                                                              |
| ------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Logging**         | You remember and type every payment       | The amount, the shop and the account are filled in. You pick a category and tap **Add**                |
| **Money coming in** | You type it                               | Money received in myBCA arrives too                                                                    |
| **Top-ups**         | A transfer and a fee to type              | One card, "BCA → OVO". **Yes, a move** saves the transfer and its fee, and it never counts as spending |
| **Double entries**  | You check for yourself                    | A payment that looks already logged is marked **Match?**, and **Same one** adds nothing                |
| **Balances**        | Only as right as your memory              | Keep up with your bank and e-wallet                                                                    |
| **Budgets**         | "Left to spend" misses what you forgot    | Counts each payment once you add it                                                                    |
| **Insights**        | Gaps where you forgot                     | A full picture of where it went                                                                        |
| **No signal**       | You can still type entries; they wait too | Caught payments wait on the iPhone and are sent with the next one                                      |

You stay in charge: nothing is saved until you tap **Add**. Promos are skipped.

### Set it up

You need an iPhone with iOS 27, and the apps you pay with, with their notifications on. In Centient, open **Menu → Settings → Auto-log payments → Connect iPhone**.

|                                           1. PAY                                            |                                          2. ADD                                           |                                            3. AUTO                                            |
| :-----------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/connect-1.webp" width="250" alt="Step 1: where do payments go?"> |  <img src="docs/screenshots/connect-2.webp" width="250" alt="Step 2: add the shortcut">   | <img src="docs/screenshots/connect-3.webp" width="250" alt="Step 3: run it on every payment"> |
|                  Add the apps you pay with, and the account each one uses.                  | Tap **Add to Shortcuts**. It copies your setup code; paste it when Shortcuts asks for it. |     Make the automation that runs **Send to Centient** after every payment notification.      |

Step 3 shows a picture of every screen. Don't skip picking **Body** at the end: without it, Centient gets no words and no payment arrives.

**Check that it works:** make a small payment, then look at Settings. _Last contact_ says when your iPhone last sent anything; _Last payment_ is the last payment caught.

| You see                                | What to do                                                                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| "Not ready yet"                        | The person who runs this Centient has not finished [their part](#turn-on-connect-iphone)                                                 |
| Last contact: Never                    | Redo step 3, and check that **Body** is picked                                                                                           |
| Last contact moves, but no new payment | Look under **Skipped** in Settings and tap **Add**. Every 3 hours it empties into **History**, kept 7 days: swipe one left to restore it |
| "Couldn't reach Centient"              | Tap **Connect again → Same iPhone** and paste the new code. Opening it always stops the old code                                         |

### What it can't do yet

- It knows the exact sentences of **myBCA** and **OVO** only. Any other app is read by the words it uses, tried so far with made-up notifications, so check the card before you tap **Add**.
- It works on **iPhone** only. On Android, or with no connection, log by typing, from a photo, or from a spreadsheet (below).

### What your iPhone can see and send

Your iPhone sends only the notification's words, only from the apps you pick, only to your own Centient. Its key can drop payments in your Inbox and nothing else: it can't read or change your data. **Disconnect** in Settings stops it at once.

## Everything else in the app

### Home: what you can still spend

<p align="center">
  <img src="docs/screenshots/home.webp" width="250" alt="Home: your money, what is left on the credit card, and budgets">
  <img src="docs/screenshots/quick-add.webp" width="250" alt="Typing kopi 25rb, parkir 5rb makes two entries ready to log">
</p>

Your money, budgets left, bills coming up and recent entries, with the log box in the middle. For what no notification tells you about, such as cash:

- **Type it:** `kopi 25rb, parkir 5rb` makes two entries. It reads everyday shorthand, Hokkien money words, transfers, dates and foreign currencies. Tap `?` for the full guide.
- **Take a photo** of a receipt or payment screen. It is read on your phone and waits in the Inbox.
- **Import a spreadsheet (CSV)** from the Menu. Rows wait in the Inbox, and a whole import can be undone.
- **Split a bill** with named people, and see who still owes you.

### Money, Bills and Projects

<p align="center">
  <img src="docs/screenshots/money.webp" width="250" alt="Money: the total and accounts as cards">
  <img src="docs/screenshots/bills.webp" width="250" alt="Bills: what is left to pay this month and a calendar">
  <img src="docs/screenshots/projects.webp" width="250" alt="Projects: money in projects and the next payout">
</p>

- **Money:** bank, e-wallet, cash, exchange, credit card and pay later accounts. Split an account into pockets, save toward goals, and set budgets per month or for a few days. Cards show their limit, their bill and installments.
- **Bills:** subscriptions and other repeating bills on a calendar, paid in one tap with Undo. A payment that matches a bill marks it paid, so adding one from your Inbox can tick it off too.
- **Projects:** money you put in someone's project that pays you a share each round, with payouts, withdrawals and past rounds. Kept out of your Home total.

### Menu

<p align="center">
  <img src="docs/screenshots/menu.webp" width="250" alt="Menu: Insights, Inbox, Import a spreadsheet, Accounts and pockets, Security and Data, Settings">
  <img src="docs/screenshots/insights.webp" width="250" alt="Insights: spending, income, savings rate and where it went">
</p>

- **Insights:** spending, income and savings rate per month or year, trends, top merchants, and a PDF or CSV to take out.
- **Inbox:** every payment waiting for your OK, whether from your iPhone, a photo or a spreadsheet.
- **Security & Data:** lock the app with Face ID, download everything (CSV or backup), start over, or delete it all. A backup can't be loaded back in yet.
- **Settings:** categories, hidden items, the day your month starts, bill reminders, and **Auto-log payments**.

**With no signal**, an installed Centient still opens, and entries you add, change or delete wait on the phone until you are back online. Everything else needs a connection.

The words the app uses (entry, pocket, cycle, tab…) are explained in [GLOSSARY.md](GLOSSARY.md).

---

## For developers

A React web app and a Hono API in one Cloudflare Worker, with D1 (database) and R2 (files).

### Run locally

```sh
npm install
cp apps/centient/.dev.vars.example apps/centient/.dev.vars   # first time only

npm run dev                      # local D1 migrations, then the Worker + app on http://localhost:8787 with live reload
npm run check                    # everything CI runs: formatting, types, lint and unit tests
npm test                         # unit, D1 and HTTP tests only (vitest)
npm run e2e                      # end-to-end (Playwright): its own server on :8790 with fresh data, never your dev data
npm run perf                     # first-paint size budget and load-time targets
npm run build -w apps/centient   # production build into apps/centient/dist/
```

- `npm run dev` runs everything in one process: Cloudflare's Vite plugin runs the Worker in workerd next to the React app, so `/api/*` and the UI share one origin.
- Locally you are signed in as `DEV_EMAIL` from `.dev.vars`. That bypass only works on localhost, private LAN addresses and `DEV_HOSTS`; in production every request needs a valid Cloudflare Access JWT.
- Fresh local data: delete `apps/centient/.wrangler/` and run `npm run dev` again.
- After a UI change, `node scripts/readme-shots.mjs` retakes every screenshot here with made-up data (needs `cwebp`).

Try auto-log without an iPhone, with `npm run dev` running:

```sh
curl -X POST http://localhost:8787/api/inbox/banner -H 'Content-Type: application/json' \
  -d '{"text":"You spent IDR 52,000.00 at Kopi Senja."}'
```

The payment appears in your local Inbox. How Centient reads a notification is in `apps/centient/src/domain/banner.ts`: exact sentences for myBCA and OVO, common payment words for every other app.

### Layout

- `packages/money` - amount parsing (25rb, 1,5jt, Rp52.500, $20, 0.001 btc) and formatting
- `packages/quickadd` - quick-add parser: abbreviations, Hokkien words, price-range context engine, currencies
- `apps/centient/src/domain` - the rules, with no I/O: ledger, cycles, bills, card bills, projects, notifications and receipts
- `apps/centient/src/modules` - one folder per domain: `routes.ts` (Hono, Zod, typed for the client) + `service.ts` (use cases). `inbox` and `phone` are the auto-log side
- `apps/centient/src/repos` - D1 SQL, one file per table group
- `apps/centient/src/middleware` - Access auth, per-request service wiring (`init.ts`), error mapping
- `apps/centient/src/cron.ts` - the timed jobs: installment interest and bill reminders at 08:00 Jakarta time, and clearing Skipped every 3 hours
- `apps/centient/migrations` - D1 schema
- `apps/centient/client` - React + Konsta UI + Vite app: Home, Money, Bills, Projects and Menu
- `scripts/shortcut.py` - builds the "Send to Centient" Shortcut
- `e2e` - Playwright tests

### Deployment

1. `npx wrangler d1 create centsdb` and put the id in `apps/centient/wrangler.toml` (the Worker is named `cts`). Create the bucket for proof of payment: `npx wrangler r2 bucket create centient-files`.
2. Protect the hostname with Cloudflare Access. In `apps/centient`, run `npx wrangler secret put` for `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`. Until both are set, every `/api` request is refused.
3. `npm run deploy` (types and tests, build, remote migrations, deploy).
4. Bill reminders (optional): set the three `VAPID_*` secrets described in `.dev.vars.example`.
5. Turn on Connect iPhone, below. Don't stop before this one: without it, everyone sees "Not ready yet" and types every payment by hand.

#### Turn on Connect iPhone

Done once by whoever runs the server. After that, each person only follows the steps in the app.

1. In Cloudflare Zero Trust, create an Access **service token**. Every phone uses it to get past the sign-in page; each person's own key then says whose Inbox a payment goes to.
2. In the Access application, add a policy with the action **Service Auth** that includes that token.
3. In `scripts/shortcut.py`, set `URL` to your own address. On a Mac, run `python3 scripts/shortcut.py <folder>`, open the file it makes, add it with the setup code left empty, then **Share → Copy iCloud Link**.
4. In `apps/centient`, run `npx wrangler secret put` for `GATE_CLIENT_ID` and `GATE_CLIENT_SECRET` (the service token) and `SHORTCUT_LINK` (the iCloud link). They work at once.

The service token expires. Set a Cloudflare notification for it, or payments stop arriving on that day.

### Test on a phone

- Same Wi-Fi: run `npm run dev`, then open `http://<your Mac's address from ipconfig getifaddr en0>:8787`. Use Share > Add to Home Screen to install it. Good for looks and flows only: a plain `http://` address has no service worker, so **the app cannot open with no signal there**, and push, passkeys and copying the setup code are off too.
- Everything a phone can do (opening offline, the offline queue after closing the app, push, the app lock): `npm run phone` serves the **production build** on port 8787 (same local data as `npm run dev`); put it behind https with the ngrok line below. Use ngrok's free static domain (`--url <name>.ngrok-free.app`): a new address each time is a new Home Screen app with nothing saved.
- From anywhere, with ngrok:
  create `apps/centient/ngrok.policy.yml` (Google sign-in, your email only), run
  `ngrok http 8787 --traffic-policy-file ngrok.policy.yml`, set `DEV_HOSTS=<your ngrok host>` in
  `apps/centient/.dev.vars`, then `npm run dev` (or `npm run phone`). Never run the tunnel without the policy file.
  ngrok's domains are already in `server.allowedHosts` (`apps/centient/vite.config.ts`); a custom domain needs adding there.
