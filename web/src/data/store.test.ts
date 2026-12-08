import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StoredRecord, SyncOp, TaskData } from '@kudo/shared';
import { KudoDb } from './db';
import { rebase } from './merge';
import { change, create, db, InvalidChange, setTransport, syncNow, syncStatus, setDatabase } from './store';

let n = 0;
let serverRev = 0;
const server = new Map<string, StoredRecord>();
const sent: SyncOp[][] = [];

beforeEach(() => {
  setDatabase(new KudoDb(`test-${n++}`));
  server.clear();
  sent.length = 0;
  serverRev = 0;
  // A tiny stand-in for the server: applies fields in arrival order, returns changes since.
  setTransport(async ({ since, ops }) => {
    sent.push(ops);
    for (const op of ops) {
      const cur = server.get(op.id);
      server.set(op.id, {
        id: op.id,
        type: op.type,
        data: { ...(cur?.data ?? {}), ...op.fields } as StoredRecord['data'],
        rev: ++serverRev,
      });
    }
    const records = [...server.values()].filter((r) => r.rev > since);
    return new Response(JSON.stringify({ records, rev: serverRev, more: false }), { status: 200 });
  });
});

describe('the device-first store', () => {
  it('saves on the device at once and sends the change on sync', async () => {
    const id = await create('task', { title: 'Buy milk' });
    expect((await db.records.get(id))?.data).toMatchObject({ title: 'Buy milk', done: false });
    expect(await db.outbox.count()).toBe(1);
    await syncNow();
    expect(await db.outbox.count()).toBe(0);
    expect(sent[0]?.[0]?.fields).toMatchObject({ title: 'Buy milk' });
    expect((await db.records.get(id))?.rev).toBe(1);
    expect(syncStatus().state).toBe('idle');
  });

  it('returns the previous values for undo', async () => {
    const id = await create('task', { title: 'Old' });
    const before = await change('task', id, { title: 'New', done: true });
    expect(before).toEqual({ title: 'Old', done: false });
  });

  it('reads fields an older record lacks as their starting value, so Undo can put them back', async () => {
    const old = { title: 'Older task', done: false } as unknown as TaskData;
    await db.records.put({ id: 'old1', type: 'task', rev: 1, data: old });
    const before = await change('task', 'old1', { carried: 1 });
    expect(before).toEqual({ carried: 0 });
    await expect(change('task', 'old1', before)).resolves.toEqual({ carried: 1 });
  });

  it('keeps changes while offline and sends them once back', async () => {
    setTransport(async () => {
      throw new TypeError('Failed to fetch');
    });
    const id = await create('task', { title: 'Offline task' });
    await syncNow();
    expect(syncStatus().state).toBe('offline');
    expect(await db.outbox.count()).toBe(1);
    expect((await db.records.get(id))?.data).toMatchObject({ title: 'Offline task' });
  });

  it('takes in changes made on another device', async () => {
    server.set('other', {
      id: 'other',
      type: 'task',
      data: { title: 'From the PC', done: false } as TaskData,
      rev: ++serverRev,
    });
    await syncNow();
    expect((await db.records.get('other'))?.data).toMatchObject({ title: 'From the PC' });
  });
});

describe('change rules', () => {
  it('refuses a change that breaks the field rules and saves nothing', async () => {
    await expect(create('task', { title: 'x'.repeat(501) })).rejects.toBeInstanceOf(InvalidChange);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.records.count()).toBe(0);
  });

  it('gives each change a later time than the one before, even in the same millisecond', async () => {
    const id = await create('task', { title: 'A' });
    await change('task', id, { title: 'B' });
    await change('task', id, { title: 'C' });
    const times = (await db.outbox.toArray()).map((o) => o.at);
    expect(times[1]).toBeGreaterThan(times[0]!);
    expect(times[2]).toBeGreaterThan(times[1]!);
  });

  it('drops a stored change the server refuses, so the rest still sync', async () => {
    await db.outbox.add({ id: 'old', type: 'task', fields: { title: '' }, at: 1 });
    const id = await create('task', { title: 'Good' });
    let calls = 0;
    setTransport(async ({ ops }) => {
      calls++;
      if (ops.some((o) => o.fields.title === '')) return new Response('{"error":"Bad value"}', { status: 400 });
      return new Response(JSON.stringify({ records: [], rev: 1, more: false }), { status: 200 });
    });
    await syncNow();
    expect(calls).toBe(2);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.records.get(id))?.data).toMatchObject({ title: 'Good' });
  });
});

describe('rebase', () => {
  it('lays unsent local changes over the server copy', () => {
    const serverCopy = { id: 'a', type: 'task', rev: 5, data: { title: 'Server', done: false } } as StoredRecord;
    const out = rebase(serverCopy, [
      { id: 'a', type: 'task', fields: { done: true }, at: 1 },
      { id: 'b', type: 'task', fields: { title: 'other record' }, at: 2 },
    ]);
    expect(out.data).toMatchObject({ title: 'Server', done: true });
    expect(out.rev).toBe(5);
  });
});

describe('steps', () => {
  it('keeps every step when several are added quickly', async () => {
    const { addStep } = await import('./actions');
    const id = await create('task', { title: 'Plan trip' });
    const stale = { ...((await db.records.get(id))!.data as TaskData), id };
    // All three calls see the same old copy of the task, as fast typing would.
    await Promise.all([addStep(stale, 'One'), addStep(stale, 'Two'), addStep(stale, 'Three')]);
    const steps = ((await db.records.get(id))!.data as TaskData).steps.map((s) => s.title);
    expect(steps.sort()).toEqual(['One', 'Three', 'Two']);
  });

  it('finishes the task when its last step is ticked, and reopens it when a step is unticked', async () => {
    const { stepFields } = await import('./actions');
    const steps = [
      { id: 'a', title: 'A', done: true },
      { id: 'b', title: 'B', done: true },
    ];
    expect(stepFields({ done: false }, steps, 5)).toMatchObject({ done: true, doneAt: 5 });
    expect(stepFields({ done: true }, [steps[0]!, { ...steps[1]!, done: false }])).toMatchObject({ done: false, doneAt: null });
    expect(stepFields({ done: false }, [])).toEqual({ steps: [] });
  });
});
