// Reading the notification an app posts after a payment (caught on the phone by a Shortcut automation), and
// pairing the banners of one top-up. Pure. Two readers:
// - `readAnyBanner`: the exact sentences of myBCA and OVO, real ones from the owner's phone (spike,
//   planning/features/product/catch-notification/A-iphone-shortcut.agent.md).
// - `readPayment`: any other app's (GoPay, Livin', a new myBCA wording), by the words a finished payment uses. It may
//   be wrong about a shop or a direction, which is fine: nothing it reads is saved before the person says so.
// Promos, points, bills due and loan offers ("Hingga 100JT") are neither.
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

// Any app's amount: Rp50.000 / Rp 50.000,00 / IDR 52,500.00 / Rp50000 / Rp50rb / Rp1,5jt.
const MONEY =
  /\b(Rp|IDR)\.?\s?(\d{1,3}(?:([.,])\d{3})(?:\3\d{3})*|\d+)(?:[.,](\d{1,2}))?(?!\d)(?:\s?(rb|ribu|k|jt|juta)\b)?/gi;
const TIMES: Record<string, number> = { rb: 1e3, ribu: 1e3, k: 1e3, jt: 1e6, juta: 1e6 };
// Money a notification also names: what is left, a limit, a fee.
const NOT_THE_AMOUNT =
  /\b(saldo|balance|sisa|limit|admin|fee|cashback|poin|points|min(?:imum|imal)?)\b[^.!?]{0,20}$/i;

type Money = { amount: number; unit: 'RP' | 'IDR'; at: number };

/** The amounts in a text, in order, the payment's own first (a balance or a fee after it). */
function moneyIn(text: string): Money[] {
  const all = [...text.matchAll(MONEY)].map(m => {
    const whole = Number(m[2].replace(/[.,]/g, ''));
    const times = TIMES[m[5]?.toLowerCase() ?? ''];
    return {
      amount: times ? Math.round(Number(`${whole}.${m[4] ?? 0}`) * times) : whole,
      unit: m[1].toUpperCase() as Money['unit'],
      at: m.index,
    };
  });
  const own = (m: Money) => !NOT_THE_AMOUNT.test(text.slice(0, m.at));
  return [...all.filter(own), ...all.filter(m => !own(m))].filter(m => m.amount > 0);
}

/**
 * The amount in a banner that is no payment, or null when it names none (points, "Hingga 100JT"). Such a banner is
 * kept a while as "skipped": a promo with a price, or a payment in words Centient doesn't know.
 */
export const amountIn = (text: string): number | null => moneyIn(text)[0]?.amount ?? null;

// The payment is over (not asked for, not refused)…
const DONE =
  /\b(berhasil|sukses|selesai|success(?:ful(?:ly)?)?|completed?|telah|sudah|menerima|diterima|terkirim|dibayar|didebit|didebet|dipotong|terpotong|masuk|received|spent|paid|sent|debited|credited|charged)\b/i;
const NOT_DONE =
  /\b(gagal|failed|ditolak|declined|dibatalkan|batal|cancel?led|menunggu|pending|belum|jatuh tempo|due|otp|expired|kedaluwarsa)\b/i;
// …and the sentence with the amount sells nothing.
const PROMO =
  /\b(promo|diskon|discount|voucher|kupon|hingga|up to|mulai dari|klaim|claim|yuk|buruan|gratis|pinjaman)\b|\d\s?%/i;
const IN =
  /\b(menerima|(?:you|you've|have) received|received (?:\S+ ){0,3}from|(?:uang|dana|saldo|transfer|gaji|cashback|refund) (?:\S+ ){0,4}?masuk|transfer(?:an)? (?:(?!ke |to )\S+ ){0,3}(?:dari|from)|diterima dari|refund|pengembalian|credited|dikreditkan|top ?up|isi saldo)\b/i;
const OUT =
  /\b(pembayaran|bayar|membayar|dibayar|belanja|pembelian|pembelanjaan|payment|paid|spent|purchase|transfer|kirim|mengirim|terkirim|sent|debited|didebit|didebet|penarikan|tarik tunai|withdraw(?:al|n)|qris|charged|dipotong|terpotong|transaksi|transaction)\b/i;
const NAME_ENDS = String.raw`(?=\s+(?:telah|sudah|berhasil|sukses|selesai|sebesar|senilai|pada|dengan|pakai|menggunakan|melalui|via|dari|ke|using|with|on|from|to|was|is|has|for|untuk|success\w*)\b|\s*\b(?:Rp|IDR)|[.!,;(](?:\s|$)|$)`;
const PAID_TO = new RegExp(String.raw`\b(?:di|ke|at|to|kepada)\s+(.{2,60}?)${NAME_ENDS}`, 'i');
const CAME_FROM = new RegExp(String.raw`\b(?:dari|from)\s+(.{2,60}?)${NAME_ENDS}`, 'i');
// "ke rekening kamu", "to your account": no name.
const NO_NAME = /^(rekening|akun|saldo|your|account|kamu|anda|bank)\b/i;

/**
 * The payment in any app's notification, or null when it tells of none: it must name an amount, say the payment is
 * over, and not sell anything in the same sentence. Money in when the words say so, else money out. The person checks
 * it in the Inbox either way.
 */
export function readPayment(text: string): Banner | null {
  const flat = text.replace(/\s+/g, ' ').trim();
  const [money] = moneyIn(flat);
  if (!money || !DONE.test(flat) || NOT_DONE.test(flat)) return null;
  // Only the sentence that names the amount is judged: a receipt may end in "Yuk, cek promo lainnya!".
  const start = Math.max(0, ...[...flat.slice(0, money.at).matchAll(/[.!?] /g)].map(m => m.index));
  const rest = flat.slice(money.at).search(/[.!?] /);
  if (PROMO.test(flat.slice(start, rest < 0 ? undefined : money.at + rest))) return null;
  const incoming = IN.test(flat);
  if (!incoming && !OUT.test(flat)) return null;
  const found = flat.match(incoming ? CAME_FROM : PAID_TO)?.[1].trim();
  const name = found && !NO_NAME.test(found) ? found : null;
  const topUp = incoming && /\btop ?up\b/i.test(flat);
  const bank = topUp ? (found?.replace(/^bank /i, '').toUpperCase() ?? null) : null;
  return {
    amount: money.amount,
    direction: incoming ? 'IN' : 'OUT',
    kind: topUp ? 'TOPUP' : 'PAYMENT',
    merchant: incoming ? null : name,
    // No name found: the notification's own words, so the card still says what it is.
    note:
      topUp && bank
        ? `Top up from ${bank}`
        : name
          ? incoming
            ? `From ${name}`
            : null
          : flat.slice(0, 120),
    bank,
  };
}

/** How the known apps write money; the others can be either. */
const WRITES: Record<string, Money['unit']> = { MYBCA: 'IDR', OVO: 'RP' };

/**
 * Which of the person's apps a banner came from, when no known sentence says so (the phone can't: iOS leaves the
 * app's name empty). The one it names, else the only one it can be, else null: the Inbox card asks for the account.
 */
export function appOf(text: string, apps: string[]): string | null {
  // As the app writes itself, capitals included: "dana masuk" is money, "DANA" is the app.
  const named = apps.filter(a =>
    new RegExp(
      `(?<![\\p{L}\\d])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`,
      'u',
    ).test(text),
  );
  if (named.length === 1) return named[0];
  const unit = moneyIn(text)[0]?.unit;
  const possible = apps.filter(a => !unit || !WRITES[a] || WRITES[a] === unit);
  return possible.length === 1 ? possible[0] : null;
}

/** An app's name as it is kept: the code of one whose sentences are known ("mybca" → MYBCA), else as typed. */
export function appKey(name: string): string {
  const typed = name.trim().replace(/\s+/g, ' ');
  return BANNER_APPS.find(a => a === typed.toUpperCase().replace(/ /g, '')) ?? typed;
}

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
