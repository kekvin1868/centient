// /api/inbox: payments waiting for the owner's OK (a CSV import or a photo's text brings them in).
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../context';
import { BANNER_APPS } from '../../domain/banner';
import { command, day, id, json, text } from '../../lib/schemas';
import { payout } from '../projects/routes';

const row = z.object({
  date: day,
  /** Signed minor units: below zero is money out. */
  amount: z
    .number()
    .int()
    .refine(n => n !== 0, 'An amount is never zero'),
  merchant: text(120).optional(),
  note: text(500).optional(),
  accountId: id,
  categoryId: id.nullish(),
});

export const inboxRoutes = new Hono<AppEnv>()
  .get('/', async c => c.json(await c.var.services.inbox.list()))

  .get('/count', async c => c.json(await c.var.services.inbox.count()))

  .post('/import', json(z.object({ rows: z.array(row).min(1).max(5000) })), async c =>
    c.json(await c.var.services.inbox.importRows(c.req.valid('json').rows), 201),
  )

  // The text the phone read off a photo (or a Shortcut's Live Text). `contentHash`: the picture's SHA-256.
  .post(
    '/capture',
    json(
      z.object({
        source: z.enum(['UPLOAD', 'SCREENSHOT', 'TEXT']),
        rawText: z.string().max(10_000),
        contentHash: z
          .string()
          .regex(/^[0-9a-f]{64}$/)
          .optional(),
        accountId: id.nullish(),
      }),
    ),
    async c => c.json(await c.var.services.inbox.capture(c.req.valid('json')), 201),
  )

  // A payment notification, sent by the phone's Shortcut automation: `text` = the banner's title and body,
  // `at` = when the phone caught it (ISO), `app` = which app posted it (left out: Centient tells by the sentence).
  // Reply: `ignored` (not a payment), `review` or `paired`, a one-line summary. An empty banner (phones do send
  // them) or a very long one is never refused: the phone keeps what is refused and sends it again with each payment.
  .post(
    '/banner',
    json(
      z.object({
        app: z.enum(BANNER_APPS).optional(),
        text: z.string().transform(t => t.slice(0, 2000)),
        at: z.string().datetime({ offset: true }).optional(),
      }),
    ),
    async c => c.json(await c.var.services.inbox.banner(c.req.valid('json')), 201),
  )

  // Settings → Auto-log payments: the person's own list of apps, each with the account its payments go to.
  .get('/apps', async c => c.json(await c.var.services.inbox.apps()))

  .put('/apps', json(z.object({ app: text(30).min(1), accountId: id.nullable() })), async c => {
    const { app, accountId } = c.req.valid('json');
    await c.var.services.inbox.saveApp(app, accountId);
    return c.json({ ok: true });
  })

  .post('/apps/remove', json(z.object({ app: text(30).min(1) })), async c => {
    await c.var.services.inbox.removeApp(c.req.valid('json').app);
    return c.json({ ok: true });
  })

  // The last payment caught, and the banners that were none (the Skipped list and its History).
  .get('/banners', async c => c.json(await c.var.services.inbox.banners()))

  .post('/misses/:id/add', async c =>
    c.json(await c.var.services.inbox.addMiss(c.req.param('id')), 201),
  )

  .post('/add-all', json(z.object({ importId: id.optional() })), async c =>
    c.json({ added: await c.var.services.inbox.addAll(c.req.valid('json').importId) }),
  )

  .delete('/imports/:id', async c =>
    c.json(await c.var.services.inbox.undoImport(c.req.param('id'))),
  )

  .patch(
    '/:id',
    json(z.object({ categoryId: id.nullable().optional(), accountId: id.optional() })),
    async c => {
      await c.var.services.inbox.update(c.req.param('id'), c.req.valid('json'));
      return c.json({ ok: true });
    },
  )

  // `command`: the entry to save instead of the item as read (the owner corrected it in the entry form).
  .post('/:id/add', json(z.object({ command: command.optional() })), async c => {
    await c.var.services.inbox.add(c.req.param('id'), c.req.valid('json').command);
    return c.json({ ok: true });
  })

  // "From a project": the money is the payout of these projects (15 = at most 45 entries, one ledger batch).
  .post(
    '/:id/paid',
    json(
      z.object({
        payouts: z
          .array(payout.extend({ projectId: id }))
          .min(1)
          .max(15),
      }),
    ),
    async c => {
      await c.var.services.inbox.paid(c.req.param('id'), c.req.valid('json').payouts);
      return c.json({ ok: true });
    },
  )

  .post('/:id/link', async c => {
    await c.var.services.inbox.link(c.req.param('id'));
    return c.json({ ok: true });
  })

  // A top-up's banners: "Yes, a move" (one transfer + its fee) or "No, 2 payments" (cards of their own again).
  .post('/:id/move', async c => {
    await c.var.services.inbox.move(c.req.param('id'));
    return c.json({ ok: true });
  })

  .post('/:id/unpair', async c => {
    await c.var.services.inbox.unpair(c.req.param('id'));
    return c.json({ ok: true });
  })

  .post('/:id/dismiss', async c => {
    await c.var.services.inbox.dismiss(c.req.param('id'));
    return c.json({ ok: true });
  });
