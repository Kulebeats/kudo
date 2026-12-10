import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { ensureAccount } from '../src/auth/account.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { connect, runMigrations, type Database } from '../src/db/client.js';
import { Mail, type MailFetch } from '../src/mail.js';

// Invented accounts and messages. Nothing reaches Microsoft or Google: the fake below answers.
const PASSWORD = 'correct horse battery';
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_test';
const config: Config = { version: '0.0.0-test', port: 0, databaseUrl: DATABASE_URL, trustProxy: 0, webDir: '', initialPassword: PASSWORD, sessionDays: 180 };
const now = Date.UTC(2026, 11, 9, 8);

interface Call {
  url: string;
  body?: string;
  auth?: string;
}

interface FakeOpts {
  refreshFails?: boolean;
  /** Gmail lists in two pages, the second holding g3. */
  gmailPaged?: boolean;
  /** The detail request for g3 fails. */
  failG3?: boolean;
}

function fakeServices(opts: FakeOpts = {}) {
  const calls: Call[] = [];
  const json = (status: number, body: unknown) => ({ status, json: async () => body });
  const http: MailFetch = async (url, init) => {
    calls.push({ url, body: init?.body, auth: init?.headers?.Authorization });
    const form = new URLSearchParams(init?.body ?? '');
    if (url.endsWith('/token')) {
      if (form.get('client_secret') !== 'secret-value') return json(401, { error: 'invalid_client' });
      if (form.get('grant_type') === 'refresh_token' && opts.refreshFails) return json(400, { error: 'invalid_grant' });
      return json(200, { access_token: 'access-1', refresh_token: form.get('grant_type') === 'refresh_token' ? 'refresh-2' : 'refresh-1' });
    }
    if (url.startsWith('https://graph.microsoft.com/v1.0/me?')) return json(200, { mail: null, userPrincipalName: 'someone@outlook.example' });
    if (url.startsWith('https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages')) {
      return json(200, {
        value: [
          { id: 'm1', subject: 'Your December bill is ready', bodyPreview: 'Amount due K450. Payment due 15 Dec.', receivedDateTime: '2026-12-09T06:00:00Z', webLink: 'https://outlook.live.com/owa/?ItemID=m1', from: { emailAddress: { name: 'City Power', address: 'bills@power.example' } } },
          { id: 'm2', subject: 'Lunch on Friday?', bodyPreview: 'Are you free?', receivedDateTime: '2026-12-09T07:00:00Z', from: { emailAddress: { name: 'A Friend', address: 'friend@mail.example' } } },
        ],
      });
    }
    if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/profile')) return json(200, { emailAddress: 'someone@gmail.example' });
    if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/messages?')) {
      if (opts.gmailPaged && new URL(url).searchParams.get('pageToken') === 'page-2') return json(200, { messages: [{ id: 'g3' }] });
      return json(200, { messages: [{ id: 'g1' }, { id: 'g2' }], ...(opts.gmailPaged ? { nextPageToken: 'page-2' } : {}) });
    }
    if (url.includes('/messages/g3?')) {
      if (opts.failG3) return json(503, { error: 'backend error' });
      return json(200, { id: 'g3', snippet: 'Please sign and return the trip form by Friday', internalDate: String(now - 1800_000), payload: { headers: [{ name: 'From', value: 'Hill School <office@school.example>' }, { name: 'Subject', value: 'Class trip form' }] } });
    }
    if (url.includes('/messages/g1?')) {
      return json(200, { id: 'g1', snippet: 'Your parcel is on its way &amp; arrives tomorrow', internalDate: String(now - 3600_000), payload: { headers: [{ name: 'From', value: 'Shop <orders@shop.example>' }, { name: 'Subject', value: 'Your order has shipped' }] } });
    }
    if (url.includes('/messages/g2?')) {
      return json(200, { id: 'g2', snippet: 'Big sale', internalDate: String(now - 7200_000), payload: { headers: [{ name: 'From', value: 'news@shop.example' }, { name: 'Subject', value: 'Weekend deals' }] } });
    }
    return json(404, { error: 'not found' });
  };
  return { http, calls };
}

describe('mail', () => {
  let database: Database;

  beforeAll(async () => {
    database = connect(DATABASE_URL);
    await runMigrations(database.db);
  });
  beforeEach(async () => {
    await database.db.execute(sql`truncate table sessions, users restart identity cascade`);
    await database.db.execute(sql`truncate table mail_accounts cascade`);
    await database.db.execute(sql`delete from server_values where name like 'mail.%'`);
    await ensureAccount(database.db, PASSWORD);
  });
  afterAll(async () => {
    await database.pool.end();
  });

  async function setup(opts: FakeOpts = {}) {
    const services = fakeServices(opts);
    const mail = new Mail(database.db, services.http, () => now);
    const agent = request.agent(createApp(config, database.db, { mail }));
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    return { agent, mail, opts, ...services };
  }

  async function signIn(agent: request.Agent, provider: 'microsoft' | 'google') {
    const start = await agent.get(`/api/mail/${provider}/start`).expect(303);
    const auth = new URL(start.headers.location as string);
    const state = auth.searchParams.get('state')!;
    return agent.get(`/api/mail/${provider}/callback?code=the-code&state=${state}`).expect(303);
  }

  it('keeps the secret on the server and shows the redirect to give Microsoft', async () => {
    const { agent } = await setup();
    await agent.post('/api/mail/apps/microsoft').send({ clientId: 'app-id', clientSecret: 'secret-value' }).expect(200);
    const { body, text } = await agent.get('/api/mail').set('X-Forwarded-Proto', 'https').expect(200);
    expect(text).not.toContain('secret-value');
    const app = body.apps.find((a: { provider: string }) => a.provider === 'microsoft');
    expect(app).toMatchObject({ configured: true, clientId: 'app-id', audience: 'personal' });
    expect(app.redirectUri).toMatch(/^https:\/\/127\.0\.0\.1:\d+\/api\/mail\/microsoft\/callback$/);
    // Saving again without a secret keeps the saved one.
    await agent.post('/api/mail/apps/microsoft').send({ clientId: 'app-id', clientSecret: '' }).expect(200);
    await agent.post('/api/mail/apps/google').send({ clientId: 'other' }).expect(400);
  });

  it('signs in to Outlook, reads the inbox, and keeps only what a rule picks out', async () => {
    const { agent, calls } = await setup();
    await agent.post('/api/mail/apps/microsoft').send({ clientId: 'app-id', clientSecret: 'secret-value' }).expect(200);
    const start = await agent.get('/api/mail/microsoft/start').expect(303);
    const auth = new URL(start.headers.location as string);
    expect(auth.origin + auth.pathname).toBe('https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize');
    expect(auth.searchParams.get('scope')).toBe('offline_access User.Read Mail.Read');
    expect(auth.searchParams.get('code_challenge_method')).toBe('S256');

    const back = await agent.get(`/api/mail/microsoft/callback?code=the-code&state=${auth.searchParams.get('state')}`).expect(303);
    expect(back.headers.location).toBe('/connections?mailAdded=someone%40outlook.example');
    const token = new URLSearchParams(calls.find((c) => c.url.endsWith('/token'))!.body);
    expect(token.get('code')).toBe('the-code');
    expect(token.get('code_verifier')).toBeTruthy();

    await agent.post('/api/mail/check').expect(200);
    const { body } = await agent.get('/api/mail/items').expect(200);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ kind: 'bill', due: '2026-12-15', from: 'City Power <bills@power.example>', subject: 'Your December bill is ready', link: 'https://outlook.live.com/owa/?ItemID=m1' });
    const status = (await agent.get('/api/mail').expect(200)).body;
    expect(status.accounts).toMatchObject([{ provider: 'microsoft', email: 'someone@outlook.example', enabled: true, error: null }]);
    expect(JSON.stringify(status)).not.toMatch(/refresh-|secret-value/);

    // Switched off, its messages stop showing; signed out, they are gone.
    await agent.post(`/api/mail/accounts/${status.accounts[0].id}`).send({ enabled: false }).expect(200);
    expect((await agent.get('/api/mail/items').expect(200)).body.items).toEqual([]);
    await agent.post(`/api/mail/accounts/${status.accounts[0].id}/remove`).expect(200);
    expect((await agent.get('/api/mail').expect(200)).body.accounts).toEqual([]);
  });

  it('reads Gmail, unescaping its previews', async () => {
    const { agent } = await setup();
    await agent.post('/api/mail/apps/google').send({ clientId: 'gid', clientSecret: 'secret-value' }).expect(200);
    const back = await signIn(agent, 'google');
    expect(back.headers.location).toBe('/connections?mailAdded=someone%40gmail.example');
    await agent.post('/api/mail/check').expect(200);
    const { items } = (await agent.get('/api/mail/items').expect(200)).body;
    expect(items).toMatchObject([{ kind: 'delivery', preview: 'Your parcel is on its way & arrives tomorrow', provider: 'google' }]);
    expect(items[0].link).toBe('https://mail.google.com/mail/?authuser=someone%40gmail.example#all/g1');
  });

  it('refuses a sign-in it did not start, and says when the service signs Lelo out', async () => {
    const { agent } = await setup({ refreshFails: true });
    await agent.post('/api/mail/apps/google').send({ clientId: 'gid', clientSecret: 'secret-value' }).expect(200);
    const forged = await agent.get('/api/mail/google/callback?code=x&state=made-up').expect(303);
    expect(forged.headers.location).toContain('mailError=');
    await signIn(agent, 'google');
    await agent.post('/api/mail/check').expect(200);
    const { accounts } = (await agent.get('/api/mail').expect(200)).body;
    expect(accounts[0].error).toBe('Signed out by the service. Sign in again.');
  });

  it('reads every page, and a failed read is read again in full once the service is back', async () => {
    const { agent, opts } = await setup({ gmailPaged: true, failG3: true });
    await agent.post('/api/mail/apps/google').send({ clientId: 'gid', clientSecret: 'secret-value' }).expect(200);
    await signIn(agent, 'google');
    await agent.post('/api/mail/check').expect(200);
    expect((await agent.get('/api/mail/items').expect(200)).body.items).toEqual([]);
    const failed = (await agent.get('/api/mail').expect(200)).body.accounts[0];
    expect(failed.error).toBeTruthy();
    // The cursor stays where the last good read left it (here, before any read).
    expect(failed.checkedAt).toBeNull();

    opts.failG3 = false;
    await agent.post('/api/mail/check').expect(200);
    const { items } = (await agent.get('/api/mail/items').expect(200)).body;
    expect(items.map((i: { kind: string }) => i.kind).sort()).toEqual(['delivery', 'school']);
    const ok = (await agent.get('/api/mail').expect(200)).body.accounts[0];
    expect(ok.error).toBeNull();
    expect(ok.checkedAt).toBeTruthy();
  });

  it('reads the last two weeks again when the rules change', async () => {
    const { agent, mail, calls, opts } = await setup();
    await agent.post('/api/mail/apps/google').send({ clientId: 'gid', clientSecret: 'secret-value' }).expect(200);
    await signIn(agent, 'google');
    await agent.post('/api/mail/check').expect(200);
    const reads = () => calls.filter((c) => c.url.includes('/messages/g1?')).length;
    expect(reads()).toBe(1);
    // Same rules and read a moment ago: nothing to do.
    await mail.check();
    expect(reads()).toBe(1);
    // Older rules: what is kept is sorted again, even while the service can't be reached...
    const accountId = (await agent.get('/api/mail').expect(200)).body.accounts[0].id as string;
    const stale = { id: `${accountId}:old`, accountId, provider: 'google', kind: 'bill', from: 'news@list.example', subject: 'Please confirm your subscription', preview: '', receivedDay: '2026-12-08', link: null, due: null };
    await database.db.execute(sql`insert into mail_items (id, account_id, data, received_at) values (${stale.id}, ${accountId}, ${JSON.stringify(stale)}::jsonb, now())`);
    await database.db.execute(sql`update server_values set value = '1' where name = 'mail.rules'`);
    opts.refreshFails = true;
    await mail.check();
    expect(reads()).toBe(1);
    expect((await agent.get('/api/mail/items').expect(200)).body.items).toMatchObject([{ kind: 'delivery' }]);
    // ...and each mailbox is read again from two weeks back once it can be, without waiting for the 15-minute turn.
    opts.refreshFails = false;
    await mail.check(true);
    expect(reads()).toBe(2);
    expect((await agent.get('/api/mail/items').expect(200)).body.items).toMatchObject([{ kind: 'delivery' }]);
    await mail.check();
    expect(reads()).toBe(2);
  });

  it('needs a signed-in session to start a sign-in', async () => {
    const app = createApp(config, database.db, { mail: new Mail(database.db, fakeServices().http, () => now) });
    await request(app).get('/api/mail/google/start').expect(303).expect('Location', '/');
    await request(app).get('/api/mail').expect(401);
  });
});
