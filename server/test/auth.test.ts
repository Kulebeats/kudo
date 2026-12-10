import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { ensureAccount, setPassword } from '../src/auth/account.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { FailureLimiter } from '../src/auth/rateLimit.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { connect, runMigrations, type Database } from '../src/db/client.js';

// Invented test values. Nothing here is a real credential.
const PASSWORD = 'correct horse battery';
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_test';

const config: Config = {
  version: '0.0.0-test',
  port: 0,
  databaseUrl: DATABASE_URL,
  trustProxy: 0,
  webDir: '',
  initialPassword: PASSWORD,
  sessionDays: 180,
};

let database: Database;

beforeAll(async () => {
  database = connect(DATABASE_URL);
  await runMigrations(database.db);
});

beforeEach(async () => {
  await database.db.execute(sql`truncate table sessions, users restart identity cascade`);
  await ensureAccount(database.db, PASSWORD);
});

afterAll(async () => {
  await database.pool.end();
});

const app = () => createApp(config, database.db);

describe('passwords', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    const hash = await hashPassword(PASSWORD);
    expect(hash).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword('wrong horse battery', hash)).toBe(false);
  });

  it('gives a different hash each time', async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD));
  });

  it('rejects a stored value it does not understand', async () => {
    expect(await verifyPassword(PASSWORD, 'plain-text')).toBe(false);
    expect(await verifyPassword(PASSWORD, 'scrypt$99$8$3$c2FsdA$a2V5')).toBe(false);
  });
});

describe('the account', () => {
  it('is created once and not overwritten by a later start', async () => {
    expect(await ensureAccount(database.db, 'a different password')).toBe('exists');
    await request(app()).post('/api/login').send({ password: 'a different password' }).expect(401);
  });

  it('refuses a short first password', async () => {
    await database.db.execute(sql`truncate table sessions, users restart identity cascade`);
    await expect(ensureAccount(database.db, 'short')).rejects.toThrow(/at least 10/);
    expect(await ensureAccount(database.db, undefined)).toBe('missing');
    await request(app()).post('/api/login').send({ password: PASSWORD }).expect(503);
  });
});

describe('signing in', () => {
  it('reports health and version without a session', async () => {
    const res = await request(app()).get('/api/health').expect(200);
    expect(res.body).toEqual({ ok: true, version: '0.0.0-test' });
  });

  it('serves the privacy page without a session', async () => {
    const res = await request(app()).get('/privacy').expect(200).expect('Content-Type', /html/);
    expect(res.text).toContain('Lelo privacy');
  });

  it('keeps /api/me closed until signed in', async () => {
    await request(app()).get('/api/me').expect(401);
  });

  it('signs in, stays signed in, and signs out', async () => {
    const agent = request.agent(app());
    const login = await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    const cookie = String(login.headers['set-cookie']);
    expect(cookie).toMatch(/kudo_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect((await agent.get('/api/me').expect(200)).body).toEqual({ username: 'kudo' });
    await agent.post('/api/logout').expect(204);
    await agent.get('/api/me').expect(401);
  });

  it('stores only a hash of the session cookie', async () => {
    const login = await request(app()).post('/api/login').send({ password: PASSWORD }).expect(200);
    const token = /kudo_session=([^;]+)/.exec(String(login.headers['set-cookie']))?.[1];
    const rows = await database.db.execute<{ token_hash: string }>(sql`select token_hash from sessions`);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.token_hash).not.toBe(token);
  });

  it('marks the cookie Secure when the request arrived over HTTPS through the proxy', async () => {
    const proxied = createApp({ ...config, trustProxy: 1 }, database.db);
    const res = await request(proxied).post('/api/login').set('X-Forwarded-Proto', 'https').send({ password: PASSWORD });
    expect(String(res.headers['set-cookie'])).toMatch(/Secure/);
  });

  it('rejects a wrong or missing password', async () => {
    await request(app()).post('/api/login').send({ password: 'not the password' }).expect(401);
    await request(app()).post('/api/login').send({}).expect(400);
    await request(app()).post('/api/login').set('Content-Type', 'application/json').send('{broken').expect(400);
  });

  it('ignores a made-up or expired session cookie', async () => {
    await request(app()).get('/api/me').set('Cookie', 'kudo_session=made-up').expect(401);
    const agent = request.agent(app());
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    await database.db.execute(sql`update sessions set expires_at = now() - interval '1 minute'`);
    await agent.get('/api/me').expect(401);
  });

  it('extends a session that is still in use', async () => {
    const agent = request.agent(app());
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    await database.db.execute(
      sql`update sessions set last_seen_at = now() - interval '2 days', expires_at = now() + interval '3 days'`,
    );
    const res = await agent.get('/api/me').expect(200);
    expect(String(res.headers['set-cookie'])).toMatch(/kudo_session=/);
    const rows = await database.db.execute<{ days: number }>(
      sql`select extract(day from expires_at - now())::int as days from sessions`,
    );
    expect(rows.rows[0]?.days).toBeGreaterThan(170);
  });

  it('pauses sign-in after five wrong passwords', async () => {
    const one = app();
    for (let i = 0; i < 5; i++) await request(one).post('/api/login').send({ password: 'not the password' }).expect(401);
    const res = await request(one).post('/api/login').send({ password: PASSWORD }).expect(429);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('counts parallel wrong passwords before checking them', async () => {
    const one = app();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => request(one).post('/api/login').send({ password: 'not the password' })),
    );
    expect(results.filter((r) => r.status === 429)).toHaveLength(3);
    expect(results.filter((r) => r.status === 401)).toHaveLength(5);
  });

  it('does not count a right password towards the limit', async () => {
    const one = app();
    for (let i = 0; i < 6; i++) await request(one).post('/api/login').send({ password: PASSWORD }).expect(200);
  });

  it('spares a device that has signed in before the pause strangers set off', async () => {
    const one = createApp({ ...config, trustProxy: 1 }, database.db);
    const mine = request.agent(one);
    const login = await mine.post('/api/login').send({ password: PASSWORD }).expect(200);
    expect(String(login.headers['set-cookie'])).toMatch(/kudo_device=[^;]+;.*Path=\/api\/login.*HttpOnly/);
    // Strangers, each from a new address, use up the fifty in total.
    for (let i = 0; i < 50; i++) await request(one).post('/api/login').set('X-Forwarded-For', `198.51.100.${i}`).send({ password: 'not the password' });
    await request(one).post('/api/login').set('X-Forwarded-For', '198.51.100.200').send({ password: PASSWORD }).expect(429);
    await mine.post('/api/login').set('X-Forwarded-For', '198.51.100.201').send({ password: PASSWORD }).expect(200);
    // A made-up mark gets no such favour.
    await request(one).post('/api/login').set('X-Forwarded-For', '198.51.100.202').set('Cookie', 'kudo_device=made.up').send({ password: PASSWORD }).expect(429);
  }, 30_000);

  it('still counts wrong passwords from a device that has signed in before', async () => {
    const one = createApp({ ...config, trustProxy: 1 }, database.db);
    const mine = request.agent(one);
    await mine.post('/api/login').send({ password: PASSWORD }).expect(200);
    for (let i = 0; i < 5; i++) await mine.post('/api/login').set('X-Forwarded-For', `198.51.100.${i}`).send({ password: 'not the password' }).expect(401);
    await mine.post('/api/login').set('X-Forwarded-For', '198.51.100.99').send({ password: PASSWORD }).expect(429);
  });

  it('ends every device mark when the password changes', async () => {
    const one = createApp({ ...config, trustProxy: 1 }, database.db);
    const mine = request.agent(one);
    await mine.post('/api/login').send({ password: PASSWORD }).expect(200);
    await setPassword(database.db, PASSWORD);
    for (let i = 0; i < 50; i++) await request(one).post('/api/login').set('X-Forwarded-For', `198.51.100.${i}`).send({ password: 'not the password' });
    await mine.post('/api/login').set('X-Forwarded-For', '198.51.100.201').send({ password: PASSWORD }).expect(429);
  }, 30_000);

  it('refuses a sign-in posted from another site', async () => {
    await request(app())
      .post('/api/login')
      .set('Origin', 'https://elsewhere.example')
      .send({ password: PASSWORD })
      .expect(403);
  });

  it('signs every device out when the password changes', async () => {
    const agent = request.agent(app());
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    await setPassword(database.db, 'a brand new password');
    await agent.get('/api/me').expect(401);
    await request(app()).post('/api/login').send({ password: PASSWORD }).expect(401);
    await request(app()).post('/api/login').send({ password: 'a brand new password' }).expect(200);
  });

  it('sends security headers and hides the server software', async () => {
    const res = await request(app()).get('/api/health');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('the failure limiter', () => {
  it('lets tries through again once the window has passed', () => {
    let now = 0;
    const limiter = new FailureLimiter(2, 1000, () => now);
    limiter.fail('a');
    expect(limiter.retryAfter('a')).toBe(0);
    limiter.fail('a');
    expect(limiter.retryAfter('a')).toBe(1);
    expect(limiter.retryAfter('b')).toBe(0);
    now = 1001;
    expect(limiter.retryAfter('a')).toBe(0);
  });
});
