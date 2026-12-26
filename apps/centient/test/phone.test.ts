// Connect iPhone (catch-notification slice A) over HTTP: a person makes a personal key in Settings, their phone's
// Shortcut sends banners with it, and the key opens nothing but the banner door. Through the localhost dev sign-in,
// which names a phone's person by its key like production does behind the gate key.
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { migrationsSql, testD1 } from './d1shim';

let env: { DB: D1Database; DEV_EMAIL: string; GATE_CLIENT_ID: string; GATE_CLIENT_SECRET: string };
beforeAll(() => {
  env = {
    DB: testD1(migrationsSql()),
    DEV_EMAIL: 'owner@test',
    GATE_CLIENT_ID: 'gate.access',
    GATE_CLIENT_SECRET: 'gate-secret',
  };
});

/** A request as the signed-in owner (dev sign-in), or as a phone when `key` is given. */
const call = async (method: string, path: string, o: { key?: string; body?: unknown } = {}) => {
  const res = await app.request(
    `http://localhost${path}`,
    {
      method,
      headers: {
        ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(o.key ? { 'X-Centient-Key': o.key } : {}),
      },
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
    },
    env,
  );
  return { status: res.status, body: (await res.json()) as any };
};
const GRAB = 'OVO\nPembayaran di Grab sebesar Rp15.000.';

describe('connect iPhone', () => {
  it('hands out a key once, with the gate key; the phone sends banners into its person’s Inbox', async () => {
    expect((await call('GET', '/api/phone')).body).toEqual({
      connected: false,
      connectedAt: null,
      heardAt: null,
    });
    const { status, body } = await call('POST', '/api/phone/connect');
    expect(status).toBe(201);
    expect(body).toEqual({
      key: expect.stringMatching(/^ck_[\w-]{43}$/),
      gate: { id: 'gate.access', secret: 'gate-secret' },
      shortcutLink: null,
    });
    expect((await call('GET', '/api/phone')).body).toMatchObject({
      connected: true,
      heardAt: null,
    });

    expect(
      await call('POST', '/api/inbox/banner', { key: body.key, body: { text: GRAB } }),
    ).toMatchObject({
      status: 201,
      body: { status: 'review', summary: 'Rp15.000 · Grab' },
    });
    expect((await call('GET', '/api/phone')).body.heardAt).toEqual(expect.any(String));
    expect((await call('GET', '/api/inbox/count')).body).toMatchObject({ waiting: 1 });
    expect((await call('GET', '/api/inbox/banners')).body.last).toMatchObject({
      amount: -15_000,
      merchant: 'Grab',
    });
  });

  it('an empty or very long banner is ignored, not refused: the phone would send it again forever', async () => {
    const { key } = (await call('POST', '/api/phone/connect')).body;
    for (const text of ['', 'promo '.repeat(500)])
      expect(await call('POST', '/api/inbox/banner', { key, body: { text } })).toMatchObject({
        status: 201,
        body: { status: 'ignored' },
      });
  });

  it('the list of apps over the door: added, checked, removed', async () => {
    const put = (body: unknown) => call('PUT', '/api/inbox/apps', { body });
    expect((await put({ app: 'GoPay', accountId: null })).status).toBe(200);
    expect((await put({ app: '  ', accountId: null })).status).toBe(400);
    expect((await call('GET', '/api/inbox/apps')).body).toEqual([
      { app: 'GoPay', accountId: null },
    ]);
    await call('POST', '/api/inbox/apps/remove', { body: { app: 'GoPay' } });
    expect((await call('GET', '/api/inbox/apps')).body).toEqual([]);
  });

  it('a phone key opens nothing but sending a banner', async () => {
    const { key } = (await call('POST', '/api/phone/connect')).body;
    for (const [method, path] of [
      ['GET', '/api/me'],
      ['GET', '/api/inbox'],
      ['GET', '/api/inbox/banner'],
      ['GET', '/api/inbox/apps'],
      ['POST', '/api/phone/connect'],
      ['DELETE', '/api/phone'],
      ['POST', '/api/lock/reset'],
    ])
      expect(await call(method, path, { key })).toMatchObject({
        status: 403,
        body: { code: 'FORBIDDEN' },
      });
  });

  it('connecting again stops the old key; disconnecting stops the new one', async () => {
    const old = (await call('POST', '/api/phone/connect')).body.key;
    const fresh = (await call('POST', '/api/phone/connect')).body.key;
    const send = (key: string) => call('POST', '/api/inbox/banner', { key, body: { text: GRAB } });
    expect(await send(old)).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });
    expect((await send(fresh)).status).toBe(201);
    expect((await call('DELETE', '/api/phone')).body).toEqual({ ok: true });
    expect((await send(fresh)).status).toBe(401);
    expect((await call('GET', '/api/phone')).body.connected).toBe(false);
  });

  it("a friend's key lands in the friend's Inbox, not the owner's", async () => {
    const friend = { ...env, DEV_EMAIL: 'friend@test' };
    const res = await app.request('http://localhost/api/phone/connect', { method: 'POST' }, friend);
    const { key } = (await res.json()) as { key: string };
    const before = (await call('GET', '/api/inbox/count')).body.waiting;
    await call('POST', '/api/inbox/banner', { key, body: { text: GRAB } });
    expect((await call('GET', '/api/inbox/count')).body.waiting).toBe(before);
    const theirs = await app.request('http://localhost/api/inbox/count', {}, friend);
    expect(await theirs.json()).toMatchObject({ waiting: 1 });
  });
});
