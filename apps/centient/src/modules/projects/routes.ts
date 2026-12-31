// /api/projects: money in someone's project that pays a share each round (slice-earnings).
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../context';
import { day, id, json, money, text } from '../../lib/schemas';

const rate = z.number().min(0).max(100);
const days = z.number().int().min(1).max(366);
const mode = z.enum(['RECURRING', 'FIXED']);
const share = z.number().int().min(0);

/** PAID for one project; the Inbox sends several of these for one transfer. */
export const payout = z.object({
  id: id.optional(),
  paidOn: day,
  share,
  paysIntoId: id.optional(),
  allBack: z.boolean().optional(),
  topUp: z.object({ amount: money, fromAccountId: id }).nullish(),
});

export const projectsRoutes = new Hono<AppEnv>()
  .get('/', async c => c.json(await c.var.services.projects.list()))

  // `id` = the account id the phone made (a repeat writes nothing). No `fromAccountId` = already running.
  .post(
    '/',
    json(
      z.object({
        id: id.optional(),
        name: text(60).min(1),
        amount: money,
        fromAccountId: id.nullish(),
        ratePct: rate,
        roundDays: days,
        mode,
        paysIntoId: id,
        startedOn: day,
      }),
    ),
    async c => c.json({ id: await c.var.services.projects.create(c.req.valid('json')) }, 201),
  )

  .patch(
    '/:id',
    json(
      z.object({
        name: text(60).min(1).optional(),
        ratePct: rate.optional(),
        roundDays: days.optional(),
        mode: mode.optional(),
        paysIntoId: id.optional(),
      }),
    ),
    async c => {
      await c.var.services.projects.update(c.req.param('id'), c.req.valid('json'));
      return c.json({ ok: true });
    },
  )

  // `toAccountId` = where the money still in it goes; null = it never came back.
  .delete('/:id', json(z.object({ toAccountId: id.nullable() })), async c => {
    await c.var.services.projects.remove(c.req.param('id'), c.req.valid('json'));
    return c.json({ ok: true });
  })

  .post('/:id/paid', json(payout), async c =>
    c.json(await c.var.services.projects.paid(c.req.param('id'), c.req.valid('json'))),
  )

  .delete('/:id/paid', async c => {
    await c.var.services.projects.unpaid(c.req.param('id'));
    return c.json({ ok: true });
  })

  .put('/:id/withdraw', json(z.object({ amount: money })), async c => {
    await c.var.services.projects.withdraw(c.req.param('id'), c.req.valid('json'));
    return c.json({ ok: true });
  })

  .delete('/:id/withdraw', async c => {
    await c.var.services.projects.cancelWithdraw(c.req.param('id'));
    return c.json({ ok: true });
  })

  .post(
    '/:id/history',
    json(z.object({ startsOn: day, paidOn: day, share, principal: money.optional() })),
    async c => {
      await c.var.services.projects.addHistory(c.req.param('id'), c.req.valid('json'));
      return c.json({ ok: true }, 201);
    },
  )

  .delete('/:id/history/:roundId', async c => {
    await c.var.services.projects.removeHistory(c.req.param('id'), c.req.param('roundId'));
    return c.json({ ok: true });
  });
