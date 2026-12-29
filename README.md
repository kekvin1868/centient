<h1 align="center"><img src="apps/centient/client/public/icons/og-image-1200x630.png" alt="Centient" width="480"></h1>

Centient: a private balance tracker on Cloudflare Workers + D1, with a React web app you can install to your phone's Home Screen.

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
