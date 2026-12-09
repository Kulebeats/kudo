import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { ensureAccount } from '../src/auth/account.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { connect, runMigrations, type Database } from '../src/db/client.js';
import { pushKeys, startReminders, type Device, type PushMessage, type Sender } from '../src/push.js';
import { sync } from '../src/sync.js';
import { WebPushError } from 'web-push';

// Invented test values. The endpoint is never contacted: the tests use a fake sender.
const PASSWORD = 'correct horse battery';
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_test';
const config: Config = { version: '0.0.0-test', port: 0, databaseUrl: DATABASE_URL, trustProxy: 0, webDir: '', initialPassword: PASSWORD, sessionDays: 180 };
const DEVICE = { endpoint: 'https://push.example.test/send/abc123', keys: { p256dh: 'BPk1Xc2b3a_test-key', auth: 'c2VjcmV0' } };

let database: Database;
let sent: { device: Device; message: PushMessage }[] = [];
let gone = false;
let refuse: number | null = null;
const fake: Sender = async (device, message) => {
  if (refuse !== null) throw new WebPushError('Received unexpected response code', refuse, {}, 'invalid JWT', device.endpoint);
  sent.push({ device, message });
  return { gone };
};

beforeAll(async () => {
  database = connect(DATABASE_URL);
  await runMigrations(database.db);
});

beforeEach(async () => {
  sent = [];
  gone = false;
  refuse = null;
  await database.db.execute(sql`truncate table sessions, users restart identity cascade`);
  await database.db.execute(sql`truncate table push_devices, push_sent`);
  await database.db.execute(sql`delete from records where type in ('task', 'prefs', 'plan') or id like 'test-%'`);
  await ensureAccount(database.db, PASSWORD);
});

afterAll(async () => {
  await database.pool.end();
});

async function signedIn() {
  const agent = request.agent(createApp(config, database.db, { sender: fake }));
  await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
  return agent;
}

describe('push sign-up', () => {
  it('needs a session', async () => {
    await request(createApp(config, database.db)).get('/api/push/key').expect(401);
  });

  it('hands out the same public key every time', async () => {
    const agent = await signedIn();
    const a = await agent.get('/api/push/key').expect(200);
    const b = await agent.get('/api/push/key').expect(200);
    expect(a.body.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(b.body.publicKey).toBe(a.body.publicKey);
    expect((await pushKeys(database.db)).publicKey).toBe(a.body.publicKey);
  });

  it('signs a device up, sends it a test and signs it out', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    const res = await agent.post('/api/push/test').send({ endpoint: DEVICE.endpoint }).expect(200);
    expect(res.body.sent).toBe(1);
    expect(sent[0]!.message.title).toBe('Notifications are on');
    await agent.post('/api/push/devices/remove').send({ endpoint: DEVICE.endpoint }).expect(204);
    await agent.post('/api/push/test').send({ endpoint: DEVICE.endpoint }).expect(404);
  });

  it('says when the push service refuses the test, instead of claiming it was sent', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    refuse = 403;
    const res = await agent.post('/api/push/test').send({ endpoint: DEVICE.endpoint }).expect(502);
    expect(res.body.error).toContain('answered 403');
    const rows = await database.db.execute(sql`select last_sent_at from push_devices`);
    expect((rows.rows[0] as { last_sent_at: unknown }).last_sent_at).toBeNull();
  });

  it('stops sending to a device once its session signs out', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    await agent.post('/api/logout').expect(204);
    const other = await signedIn();
    await other.post('/api/push/test').send({ endpoint: DEVICE.endpoint }).expect(404);
    expect(sent).toEqual([]);
  });

  it('stops sending to every device when the password changes', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    // A password change ends every session; the devices go with them.
    await database.db.execute(sql`delete from sessions`);
    const rows = await database.db.execute(sql`select count(*)::int as n from push_devices`);
    expect((rows.rows[0] as { n: number }).n).toBe(0);
  });

  it('refuses an endpoint that is not HTTPS', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send({ ...DEVICE, endpoint: 'http://push.example.test/x' }).expect(400);
  });

  it('forgets a device the push service says is gone', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    gone = true;
    await agent.post('/api/push/test').send({ endpoint: DEVICE.endpoint }).expect(404);
    gone = false;
    await agent.post('/api/push/test').send({ endpoint: DEVICE.endpoint }).expect(404);
  });
});

describe('reminder check', () => {
  // 08:00 UTC on 8 Dec 2026 is 10:00 in Lusaka.
  const tenAm = Date.UTC(2026, 11, 8, 8, 0);

  it('sends a task reminder once, when it falls due', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    await sync(database.db, 0, [
      { id: 'test-r1', type: 'task', fields: { title: 'Call the bank', day: '2026-12-08', time: '10:00', reminder: 'at-time' }, at: 1 },
      { id: 'prefs', type: 'prefs', fields: { timeZone: 'Africa/Lusaka' }, at: 1 },
    ]);
    let clock = tenAm - 60_000;
    const reminders = startReminders(database.db, { sender: fake, now: () => clock, everyMs: 3_600_000 });
    try {
      // 09:59: nothing yet.
      expect(await reminders.tick()).toEqual([]);
      clock = tenAm;
      const due = await reminders.tick();
      expect(due.map((a) => a.title)).toEqual(['Call the bank']);
      expect(sent.map((s) => s.message.title)).toEqual(['Call the bank']);
      expect(sent[0]!.message.url).toBe('/?task=test-r1');
      // A second check over the same minutes, as after a restart, sends nothing again.
      clock = tenAm + 60_000;
      const again = startReminders(database.db, { sender: fake, now: () => clock, everyMs: 3_600_000 });
      expect(await again.tick()).toEqual([]);
      again.stop();
      expect(sent).toHaveLength(1);
    } finally {
      reminders.stop();
    }
  });

  it('sends nothing for a switched-off kind of alert', async () => {
    const agent = await signedIn();
    await agent.post('/api/push/devices').send(DEVICE).expect(204);
    await sync(database.db, 0, [
      { id: 'test-r2', type: 'task', fields: { title: 'Quiet one', day: '2026-12-08', time: '10:00', reminder: 'at-time' }, at: 1 },
      { id: 'prefs', type: 'prefs', fields: { timeZone: 'Africa/Lusaka', taskAlerts: false }, at: 1 },
    ]);
    let clock = tenAm - 60_000;
    const reminders = startReminders(database.db, { sender: fake, now: () => clock, everyMs: 3_600_000 });
    await reminders.tick();
    clock = tenAm;
    expect(await reminders.tick()).toEqual([]);
    reminders.stop();
  });
});
