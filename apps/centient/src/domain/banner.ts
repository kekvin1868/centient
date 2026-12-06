// Reading the notification an app posts after a payment (caught on the phone by a Shortcut automation), and
// pairing the banners of one top-up. Pure. The sentences are the real ones from the owner's phone (spike,
// planning/features/product/catch-notification/A-iphone-shortcut.agent.md): only these are read, so promos,
// points and loan offers ("Hingga 100JT") are never mistaken for a payment.
export const BANNER_APPS = ['MYBCA', 'OVO'] as const;
export type BannerApp = (typeof BANNER_APPS)[number];

export type Banner = {
  /** Rupiah, above zero. */
  amount: number;
  direction: 'OUT' | 'IN';
  /** PAYMENT: money spent or received; TOPUP: money into the e-wallet from a bank; FEE: the e-wallet's top-up fee. */
  kind: 'PAYMENT' | 'TOPUP' | 'FEE';
  merchant: string | null;
  note: string | null;
  /** The bank a top-up or its fee came from ("BCA"). */
  bank: string | null;
};

/** The app a bank's own banners come from (a top-up "melalui Bank BCA" pairs with a myBCA banner). */
export const APP_OF_BANK: Record<string, BannerApp> = { BCA: 'MYBCA' };

// myBCA writes English amounts (IDR 1,000.00), OVO Indonesian ones (Rp20.000).
const IDR = String.raw`IDR\s?(\d{1,3}(?:,\d{3})*)(?:\.\d{2})?`;
const RP = String.raw`Rp\s?(\d{1,3}(?:\.\d{3})*)`;
// myBCA names the kind of payment instead of a shop for these: no merchant to remember.
const NO_MERCHANT = /^(account transfer|payment|transfer)$/i;

type Rule = { re: RegExp; read: (m: RegExpMatchArray) => Banner };
/** A banner's payment from its matched amount text; money out by default, `o` changes the rest. */
const payment = (amount: string, merchant: string | null, o: Partial<Banner> = {}): Banner => ({
  amount: Number(amount.replace(/[.,]/g, '')),
  direction: 'OUT',
  kind: 'PAYMENT',
  merchant: merchant && !NO_MERCHANT.test(merchant) ? merchant : null,
  note: null,
  bank: null,
  ...o,
});

const RULES: Record<BannerApp, Rule[]> = {
  MYBCA: [
    // You spent IDR 1,000.00 at Account Transfer.
    { re: new RegExp(`You spent ${IDR} at (.+?)\\.?$`, 'i'), read: m => payment(m[1], m[2]) },
    // You received IDR 1,000.00 from ****AEL ****ONO at Account Transfer category.
    {
      re: new RegExp(`You received ${IDR} from (.+?) at .+? category\\.?$`, 'i'),
      read: m => payment(m[1], null, { direction: 'IN', note: `From ${m[2]}` }),
    },
  ],
  OVO: [
    // Top up sebesar Rp10.000 melalui Bank BCA, telah berhasil
    {
      re: new RegExp(`Top ?up sebesar ${RP} melalui (?:Bank )?(\\w+)`, 'i'),
      read: m =>
        payment(m[1], null, {
          direction: 'IN',
          kind: 'TOPUP',
          bank: m[2].toUpperCase(),
          note: `Top up from ${m[2].toUpperCase()}`,
        }),
    },
    // Rp1.000 telah dipotong dari OVO Cash untuk biaya top up dari Bank BCA
    {
      re: new RegExp(
        `${RP} telah dipotong dari OVO Cash untuk biaya top ?up(?: dari (?:Bank )?(\\w+))?`,
        'i',
      ),
      read: m =>
        payment(m[1], null, { kind: 'FEE', bank: m[2]?.toUpperCase() ?? null, note: 'Top up fee' }),
    },
    // Pembayaran di Grab sebesar Rp15.000.
    { re: new RegExp(`Pembayaran di (.+?) sebesar ${RP}`, 'i'), read: m => payment(m[2], m[1]) },
    // Yay, pembayaran sebesar Rp20.000 di warteg Mamoka Bahari, PAL telah berhasil 🥳✨
    {
      re: new RegExp(`pembayaran sebesar ${RP} di (.+?) telah berhasil`, 'i'),
      read: m => payment(m[1], m[2]),
    },
  ],
};

/** The payment a banner tells of, or null when it is anything else (a promo, points, a failed try). */
export function readBanner(app: BannerApp, text: string): Banner | null {
  // A banner's body wraps onto several lines (a name can break in two): read it as one.
  const flat = text.replace(/\s+/g, ' ').trim();
  for (const r of RULES[app]) {
    const m = flat.match(r.re);
    if (m) {
      const b = r.read(m);
      if (b.amount > 0) return { ...b, merchant: b.merchant?.trim().slice(0, 120) || null };
    }
  }
  return null;
}

/**
 * The app and payment a banner tells of, trying every app's sentences: the phone's one automation sends the banners
 * of all apps without saying which one posted it. myBCA writes English with IDR, OVO Indonesian with Rp, so no
 * sentence of one app is ever read by the other's rules.
 */
export function readAnyBanner(text: string): { app: BannerApp; banner: Banner } | null {
  for (const app of BANNER_APPS) {
    const banner = readBanner(app, text);
    if (banner) return { app, banner };
  }
  return null;
}

const IDR_AMOUNT = new RegExp(String.raw`\b${IDR}`, 'i');
const RP_AMOUNT = new RegExp(String.raw`\b${RP}`, 'i');

/**
 * The first amount in a banner no rule reads, or null when it names none (a promo, points, "Hingga 100JT"). Such a
 * banner is kept a while as "not understood": a payment in a sentence Centient doesn't know yet, or a promo with a
 * price.
 */
export function amountIn(text: string): number | null {
  const m = text.match(IDR_AMOUNT) ?? text.match(RP_AMOUNT);
  return m ? Number(m[1].replace(/[.,]/g, '')) || null : null;
}

/** The app a banner no rule reads most likely came from: myBCA writes IDR, OVO Rp. */
export const guessApp = (text: string): BannerApp | null =>
  IDR_AMOUNT.test(text) ? 'MYBCA' : RP_AMOUNT.test(text) ? 'OVO' : null;

/** A banner waiting in the Inbox, as pairing sees it. `amount` is signed (below zero = money out). */
export type Caught = {
  id: string;
  app: string;
  amount: number;
  pairId: string | null;
  kind: Banner['kind'];
  /** The bank a top-up came from ("BCA"); null for the rest. */
  bank: string | null;
};

/**
 * A top-up shows as three banners within a minute: the e-wallet's "Top up" (money in), its fee, and the bank's
 * "You spent" (money out, same amount). They are one move, so they share the top-up's id as their pair id. A pair
 * forms only once the bank side is there (then a fee waiting beside the top-up joins too): with the bank's banner
 * missed, the top-up and its fee stay cards of their own. `recent` = banners still waiting that arrived in the last
 * few minutes, newest first. Returns the ids that join the pair (the fresh one included), or nothing to pair.
 */
export function pairUp(fresh: Caught, recent: Caught[]) {
  const free = recent.filter(r => r.pairId === null);
  // The bank's "You spent" of a top-up: the same amount out, from the app of the bank it names.
  const isBankSide = (topup: Caught, c: Caught) =>
    c.kind === 'PAYMENT' && c.amount === -topup.amount && c.app === APP_OF_BANK[topup.bank ?? ''];
  const feeOf = (topup: Caught) => free.find(r => r.kind === 'FEE' && r.app === topup.app);
  const pair = (topup: Caught, ids: (string | undefined)[]) => ({
    pairId: topup.id,
    ids: ids.filter(x => x !== undefined),
  });

  if (fresh.kind === 'TOPUP') {
    const out = free.find(c => isBankSide(fresh, c));
    return out ? pair(fresh, [fresh.id, out.id, feeOf(fresh)?.id]) : null;
  }
  if (fresh.kind === 'FEE') {
    // A fee after the move formed joins it, once.
    const topup = recent.find(
      t =>
        t.kind === 'TOPUP' &&
        t.pairId === t.id &&
        t.app === fresh.app &&
        !recent.some(c => c.pairId === t.id && c.kind === 'FEE'),
    );
    return topup ? pair(topup, [fresh.id, topup.id]) : null;
  }
  const topup = free.find(t => t.kind === 'TOPUP' && isBankSide(t, fresh));
  return topup ? pair(topup, [fresh.id, topup.id, feeOf(topup)?.id]) : null;
}
