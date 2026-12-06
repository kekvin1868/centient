// /api/phone: Connect iPhone, so the phone's Shortcut can send payment banners (catch-notification slice A).
import { Hono } from 'hono';
import type { AppEnv } from '../../context';

export const phoneRoutes = new Hono<AppEnv>()
  .get('/', async c => c.json(await c.var.services.phone.status()))

  // The new key is in this answer only: it can't be read again.
  .post('/connect', async c => c.json(await c.var.services.phone.connect(), 201))

  .delete('/', async c => {
    await c.var.services.phone.disconnect();
    return c.json({ ok: true });
  });
