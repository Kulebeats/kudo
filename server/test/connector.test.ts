import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import type { NewAccessKey, TaskData } from '@kudo/shared';
import { ensureAccount, setPassword } from '../src/auth/account.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { connect, runMigrations, type Database } from '../src/db/client.js';
import { sync } from '../src/sync.js';

// Invented test values. Nothing here is a real credential.
const PASSWORD = 'correct horse battery';
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_test';
const config: Config = { version: '0.0.0-test', port: 0, databaseUrl: DATABASE_URL, trustProxy: 0, webDir: '', initialPassword: PASSWORD, sessionDays: 180 };

let database: Database;
let key = '';
let n = 0;

beforeAll(async () => {
  database = connect(DATABASE_URL);
  await runMigrations(database.db);
});

beforeEach(async () => {
  await database.db.execute(sql`truncate table sessions, users, access_keys restart identity cascade`);
  await database.db.execute(sql`delete from records where type = 'task' or id like 'test-%'`);
  await ensureAccount(database.db, PASSWORD);
  const agent = request.agent(createApp(config, database.db));
  await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
  key = ((await agent.post('/api/access-keys').send({ name: 'Claude' }).expect(201)).body as NewAccessKey).key;
});

afterAll(async () => {
  await database.pool.end();
});

const app = () => createApp(config, database.db);
const post = (body: unknown, auth: string | null = key) => {
  const r = request(app()).post('/mcp').set('Accept', 'application/json, text/event-stream');
  if (auth !== null) void r.set('Authorization', `Bearer ${auth}`);
  return r.send(body as object);
};

/** Calls a tool and gives back what it answered, parsed. */
async function tool<T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await post({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }).expect(200);
  const result = (res.body as { result: { isError?: boolean; content: { text: string }[] } }).result;
  if (result.isError) throw new Error(result.content[0]!.text);
  return JSON.parse(result.content[0]!.text) as T;
}

async function stored(id: string): Promise<TaskData> {
  const all = await sync(database.db, 0, []);
  return all.records.find((r) => r.id === id)!.data as TaskData;
}

describe('access keys', () => {
  it('needs a session to make one, shows the key once and keeps only a hash', async () => {
    await request(app()).post('/api/access-keys').send({}).expect(401);
    expect(key).toMatch(/^lelo_[\w-]{40,}$/);
    const agent = request.agent(app());
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    const listed = await agent.get('/api/access-keys').expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(key);
    expect(listed.body.keys).toHaveLength(1);
    expect(listed.body.url).toMatch(/\/mcp$/);
    const rows = await database.db.execute(sql`select token_hash from access_keys`);
    expect(JSON.stringify(rows.rows)).not.toContain(key);
  });

  it('stops working once removed, and when the password changes', async () => {
    const agent = request.agent(app());
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    const second = ((await agent.post('/api/access-keys').send({ name: 'Other' }).expect(201)).body as NewAccessKey);
    const id = second.keys.find((k) => k.name === 'Other')!.id;
    await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, second.key).expect(200);
    await agent.post(`/api/access-keys/${id}/remove`).expect(200);
    await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, second.key).expect(401);
    await setPassword(database.db, 'another long password');
    await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).expect(401);
  });

  it('does not open the rest of Lelo', async () => {
    await request(app()).post('/api/sync').set('Authorization', `Bearer ${key}`).send({ since: 0, ops: [] }).expect(401);
    await request(app()).get('/api/access-keys').set('Authorization', `Bearer ${key}`).expect(401);
  });
});

describe('the connector', () => {
  it('refuses a missing or wrong key, and a signed-in browser without one', async () => {
    await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, null).expect(401);
    await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'lelo_wrong').expect(401);
    const agent = request.agent(app());
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    await agent.post('/mcp').set('Accept', 'application/json, text/event-stream').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).expect(401);
    await request(app()).get('/mcp').set('Authorization', `Bearer ${key}`).expect(405);
  });

  it('answers the opening handshake and lists its tools, none of which deletes', async () => {
    const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }).expect(200);
    expect(init.body.result.serverInfo.name).toBe('lelo');
    const res = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }).expect(200);
    const tools = res.body.result.tools as { name: string; annotations: { readOnlyHint: boolean; destructiveHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(['add_task', 'complete_task', 'find_tasks', 'get_plan', 'get_task', 'list_lists', 'update_task']);
    expect(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name).sort()).toEqual(['find_tasks', 'get_plan', 'get_task', 'list_lists']);
    expect(tools.some((t) => t.annotations.destructiveHint)).toBe(false);
  });

  it('adds a task with a reminder, labelled as from Claude', async () => {
    const plan = await tool<{ today: string }>('get_plan');
    const { added } = await tool<{ added: { id: string } }>('add_task', { title: 'Test the deploy on my phone', day: plan.today, time: '09:00', list: 'projects', steps: ['Open it', 'Sign in'] });
    const t = await stored(added.id);
    expect(t).toMatchObject({ title: 'Test the deploy on my phone', day: plan.today, time: '09:00', reminder: 'at-time', listId: 'projects', labels: ['claude'], done: false });
    expect(t.steps.map((s) => s.title)).toEqual(['Open it', 'Sign in']);
    const again = await tool<{ today_tasks: { id: string }[] }>('get_plan');
    expect(again.today_tasks.map((x) => x.id)).toContain(added.id);
  });

  it('says what is wrong instead of saving something broken', async () => {
    await expect(tool('add_task', { title: 'No day', time: '09:00' })).rejects.toThrow(/needs a day/);
    await expect(tool('add_task', { title: 'Bad day', day: '2026-02-30' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(tool('add_task', { title: 'Bad list', list: 'Nowhere' })).rejects.toThrow(/Projects/);
    await expect(tool('get_task', { id: 'missing' })).rejects.toThrow(/No task/);
  });

  it('finds, changes and finishes a task', async () => {
    await sync(database.db, 0, [{ id: 'test-a', type: 'task', fields: { title: 'Renew passport', notes: 'Form at home' }, at: 1000 }]);
    const found = await tool<{ tasks: { id: string }[] }>('find_tasks', { words: 'passport' });
    expect(found.tasks.map((t) => t.id)).toEqual(['test-a']);
    await tool('update_task', { id: 'test-a', day: '2027-01-12', time: '10:30', add_to_notes: 'Bring photos', important: true });
    expect(await stored('test-a')).toMatchObject({ day: '2027-01-12', time: '10:30', notes: 'Form at home\nBring photos', important: true });
    await tool('update_task', { id: 'test-a', day: null });
    expect(await stored('test-a')).toMatchObject({ day: null, time: null });
    await tool('complete_task', { id: 'test-a' });
    expect((await stored('test-a')).done).toBe(true);
    expect((await tool<{ count: number }>('find_tasks', { words: 'passport' })).count).toBe(0);
    await tool('complete_task', { id: 'test-a', done: false });
    expect(await stored('test-a')).toMatchObject({ done: false, doneAt: null });
  });

  it('finishes a task when its last step is ticked', async () => {
    const { added } = await tool<{ added: { id: string; steps: { id: string }[] } }>('add_task', { title: 'Pack', steps: ['Socks', 'Belt'] });
    await tool('update_task', { id: added.id, tick_steps: [added.steps[0]!.id] });
    expect((await stored(added.id)).done).toBe(false);
    await tool('update_task', { id: added.id, tick_steps: [added.steps[1]!.id] });
    expect((await stored(added.id)).done).toBe(true);
    await expect(tool('update_task', { id: added.id, tick_steps: ['nope'] })).rejects.toThrow(/no step/);
  });

  it('brings a repeating task back on its next day, and takes that back when reopened', async () => {
    const { today } = await tool<{ today: string }>('get_plan');
    const { added } = await tool<{ added: { id: string } }>('add_task', { title: 'Water plants', day: today, repeat: 'weekly' });
    const done = await tool<{ repeatsNextOn: string }>('complete_task', { id: added.id });
    const first = await stored(added.id);
    expect(first.nextId).toBeTruthy();
    expect(await stored(first.nextId!)).toMatchObject({ title: 'Water plants', day: done.repeatsNextOn, done: false, repeat: 'weekly' });
    await tool('complete_task', { id: added.id, done: false });
    expect((await stored(first.nextId!)).deleted).toBe(true);
    expect((await stored(added.id)).nextId).toBeNull();
  });
  it('reads records saved before newer fields existed', async () => {
    await database.db.execute(sql`insert into records (id, type, data, field_times) values ('test-old', 'task', '{"title":"Old import","done":false,"deleted":false,"steps":[],"notes":"","reminder":"none","backlog":false,"createdAt":1,"order":1}', '{}')`);
    const lists = await tool<{ lists: { name: string; sections: string[] }[] }>('list_lists');
    expect(lists.lists.map((l) => l.name)).toEqual(expect.arrayContaining(['Projects', 'Groceries']));
    const found = await tool<{ tasks: { id: string }[] }>('find_tasks', { words: 'old import' });
    expect(found.tasks.map((t) => t.id)).toEqual(['test-old']);
    await tool('get_task', { id: 'test-old' });
  });

  it('makes one next copy when a repeating task is finished twice at once', async () => {
    const { today } = await tool<{ today: string }>('get_plan');
    const { added } = await tool<{ added: { id: string } }>('add_task', { title: 'Twice at once', day: today, repeat: 'daily' });
    await Promise.all([tool('complete_task', { id: added.id }), tool('complete_task', { id: added.id })]);
    const all = await sync(database.db, 0, []);
    const copies = all.records.filter((r) => r.type === 'task' && (r.data as TaskData).title === 'Twice at once' && !(r.data as TaskData).deleted);
    expect(copies).toHaveLength(2);
  });
});
