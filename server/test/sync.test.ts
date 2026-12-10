import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { ensureAccount } from '../src/auth/account.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { connect, runMigrations, type Database } from '../src/db/client.js';
import { sync } from '../src/sync.js';

// Invented test values.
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
  await database.db.execute(sql`delete from records where type = 'task' or id like 'test-%'`);
  await ensureAccount(database.db, PASSWORD);
});

afterAll(async () => {
  await database.pool.end();
});

async function signedIn() {
  const agent = request.agent(createApp(config, database.db));
  await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
  return agent;
}

describe('sync', () => {
  it('starts with the three kinds and two lists', async () => {
    const res = await sync(database.db, 0, []);
    const names = res.records.filter((r) => r.id !== undefined && !r.id.startsWith('test-')).map((r) => `${r.type}:${(r.data as { name: string }).name}`);
    expect(names).toEqual(expect.arrayContaining(['kind:People', 'kind:Work', 'kind:Errands', 'list:Projects', 'list:Groceries']));
  });

  it('creates a task with defaults for the fields not sent', async () => {
    const res = await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'Buy milk', kindId: 'errands' }, at: 1000 }]);
    const task = res.records.find((r) => r.id === 't1');
    expect(task?.data).toMatchObject({ title: 'Buy milk', kindId: 'errands', done: false, steps: [], backlog: false, deleted: false });
  });

  it('returns only what changed since the given rev', async () => {
    const first = await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'One' }, at: 1000 }]);
    const second = await sync(database.db, first.rev, [{ id: 't2', type: 'task', fields: { title: 'Two' }, at: 1000 }]);
    expect(second.records.map((r) => r.id)).toEqual(['t2']);
    const third = await sync(database.db, second.rev, []);
    expect(third.records).toEqual([]);
    expect(third.rev).toBe(second.rev);
  });

  it('keeps both changes when two devices change different fields', async () => {
    await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'Call bank' }, at: 1000 }]);
    // The phone ticks it while offline; the PC renames it later. Both survive.
    await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'Call the bank' }, at: 3000 }]);
    const res = await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { done: true }, at: 2000 }]);
    expect(res.records.find((r) => r.id === 't1')?.data).toMatchObject({ title: 'Call the bank', done: true });
  });

  it('lets the later change win on the same field, whatever order they arrive in', async () => {
    await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'Later' }, at: 5000 }]);
    const res = await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'Earlier' }, at: 4000 }]);
    expect(res.records.find((r) => r.id === 't1')?.data).toMatchObject({ title: 'Later' });
  });

  it('does not let a clock far in the future block later edits', async () => {
    const now = 1_000_000;
    await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'From the future' }, at: now + 10_000_000 }], now);
    const res = await sync(database.db, 0, [{ id: 't1', type: 'task', fields: { title: 'Fixed' }, at: now + 120_000 }], now + 120_000);
    expect(res.records.find((r) => r.id === 't1')?.data).toMatchObject({ title: 'Fixed' });
  });

  it('applies several changes to one record in one go', async () => {
    const res = await sync(database.db, 0, [
      { id: 't1', type: 'task', fields: { title: 'A' }, at: 1 },
      { id: 't1', type: 'task', fields: { title: 'B', day: '2026-12-08' }, at: 2 },
    ]);
    expect(res.records.filter((r) => r.id === 't1')).toHaveLength(1);
    expect(res.records.find((r) => r.id === 't1')?.data).toMatchObject({ title: 'B', day: '2026-12-08' });
  });

  it('keeps the later of two changes made in the same millisecond', async () => {
    await sync(database.db, 0, [
      { id: 't1', type: 'task', fields: { title: 'Trip', steps: [] }, at: 7000 },
      { id: 't1', type: 'task', fields: { steps: [{ id: 'a', title: 'One', done: false }] }, at: 7000 },
    ]);
    const res = await sync(database.db, 0, [
      { id: 't1', type: 'task', fields: { steps: [{ id: 'a', title: 'One', done: false }, { id: 'b', title: 'Two', done: false }] }, at: 7000 },
    ]);
    expect((res.records.find((r) => r.id === 't1')?.data as { steps: unknown[] }).steps).toHaveLength(2);
  });

  it('hands out revs in commit order when devices sync at the same time', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => sync(database.db, 0, [{ id: `c${i}`, type: 'task', fields: { title: `T${i}` }, at: 1 }])),
    );
    expect(results).toHaveLength(6);
    const all = await sync(database.db, 0, []);
    const revs = all.records.filter((r) => r.id.startsWith('c')).map((r) => r.rev);
    expect(new Set(revs).size).toBe(6);
  });

  it('never changes the type of an existing id', async () => {
    await sync(database.db, 0, [{ id: 'test-x', type: 'list', fields: { name: 'A list' }, at: 1 }]);
    const res = await sync(database.db, 0, [{ id: 'test-x', type: 'task', fields: { title: 'Sneaky' }, at: 2 }]);
    const rec = res.records.find((r) => r.id === 'test-x');
    expect(rec?.type).toBe('list');
    expect(rec?.data).not.toHaveProperty('title');
  });

  it('lets a seeded kind be renamed', async () => {
    const at = Date.now();
    const res = await sync(database.db, 0, [{ id: 'errands', type: 'kind', fields: { name: 'Home' }, at }]);
    expect(res.records.find((r) => r.id === 'errands')?.data).toMatchObject({ name: 'Home', colour: 'errands' });
    await sync(database.db, 0, [{ id: 'errands', type: 'kind', fields: { name: 'Errands' }, at: at + 1 }]);
  });
});

describe('the sync endpoint', () => {
  it('needs a session', async () => {
    await request(createApp(config, database.db)).post('/api/sync').send({ since: 0, ops: [] }).expect(401);
  });

  it('syncs for a signed-in device', async () => {
    const agent = await signedIn();
    const res = await agent
      .post('/api/sync')
      .send({ since: 0, ops: [{ id: 't9', type: 'task', fields: { title: 'Hello', steps: [{ id: 's1', title: 'First', done: false }] }, at: 1 }] })
      .expect(200);
    expect(res.body.records.find((r: { id: string }) => r.id === 't9').data.steps).toHaveLength(1);
    expect(res.body.more).toBe(false);
  });

  it('takes saved views and templates', async () => {
    const agent = await signedIn();
    const ops = [
      { id: 'test-v1', type: 'view', fields: { name: 'Waiting', label: 'waiting', important: true, when: 'week', words: '', kindId: null, listId: null, order: 1 }, at: 1000 },
      { id: 'test-tp1', type: 'template', fields: { name: 'Month end', items: 'Pay rent\nSend invoices', asSteps: false, listId: null, kindId: null, order: 1 }, at: 1000 },
    ];
    const res = await agent.post('/api/sync').send({ since: 0, ops }).expect(200);
    const types = (res.body as { records: { id: string; type: string }[] }).records.filter((r) => r.id.startsWith('test-')).map((r) => r.type);
    expect(types.sort()).toEqual(['template', 'view']);
  });

  it('refuses bad changes and says why', async () => {
    const agent = await signedIn();
    const bad = async (ops: unknown, why: RegExp) => {
      const res = await agent.post('/api/sync').send({ since: 0, ops }).expect(400);
      expect(res.body.error).toMatch(why);
    };
    await bad([{ id: 't1', type: 'task', fields: { title: '' }, at: 1 }], /title/);
    await bad([{ id: 't1', type: 'task', fields: { colour: 'red' }, at: 1 }], /Unknown field/);
    // Names every object has are not fields either.
    await bad([{ id: 't1', type: 'task', fields: { constructor: 'x' }, at: 1 }], /Unknown field/);
    await bad([{ id: 't1', type: 'task', fields: { toString: 'x' }, at: 1 }], /Unknown field/);
    await bad([{ id: 't1', type: 'task', fields: JSON.parse('{"__proto__":{"a":1}}') as Record<string, unknown>, at: 1 }], /Unknown field/);
    await bad([{ id: 't1', type: 'task', fields: { day: '2026-02-31' }, at: 1 }], /day/);
    await bad([{ id: 't1', type: 'task', fields: { time: '25:00' }, at: 1 }], /time/);
    await bad([{ id: 'has space', type: 'task', fields: { title: 'x' }, at: 1 }], /bad id/);
    await bad([{ id: 't1', type: 'user', fields: { title: 'x' }, at: 1 }], /bad type/);
    await bad([{ id: 't1', type: 'task', fields: { steps: [{ id: 's', title: 'x', done: 'yes' }] }, at: 1 }], /steps/);
    await agent.post('/api/sync').send({ since: -1, ops: [] }).expect(400);
  });
});
