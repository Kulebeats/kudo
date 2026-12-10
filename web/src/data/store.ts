import { checkFields, DEFAULTS, MAX_OPS_PER_SYNC, type DataOf, type RecordType, type StoredRecord, type SyncResponse } from '@kudo/shared';
import { KudoDb, type OutboxOp } from './db';
import { previousValues, rebase } from './merge';

// The device-first data layer. Every read and write goes to IndexedDB on this device first, so the
// app is instant. Changes queue in an outbox and are sent to the server; the server's merged copies
// come back and replace the local ones, with any still-unsent local changes laid on top.

export let db = new KudoDb();

/** For tests: a fresh database under another name. */
export function setDatabase(next: KudoDb): void {
  db = next;
}

/** Thrown when a change breaks the field rules. Nothing is saved, so a bad change can never block sync. */
export class InvalidChange extends Error {}

let lastAt = 0;
/** Change times on this device always go up, even within one millisecond, so their order is kept. */
function nextAt(): number {
  lastAt = Math.max(Date.now(), lastAt + 1);
  return lastAt;
}

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

/** Changes some fields of a record (creating it if needed) and returns the values they had before. */
export function change<T extends RecordType>(type: T, id: string, fields: Partial<DataOf[T]>): Promise<Partial<DataOf[T]>> {
  return changeWith(type, id, () => fields);
}

/**
 * Like change, but the fields are worked out from the record as it is on the device at that moment,
 * inside the same transaction. Quick edits in a row (adding steps fast) then never lose one another.
 */
export async function changeWith<T extends RecordType>(
  type: T,
  id: string,
  compute: (current: DataOf[T]) => Partial<DataOf[T]> | null,
): Promise<Partial<DataOf[T]>> {
  let before: Record<string, unknown> = {};
  await db.transaction('rw', db.records, db.outbox, async () => {
    const at = nextAt();
    const current = await db.records.get(id);
    // Fields added in a later version are missing from older records: they read as their starting value.
    const data = { ...DEFAULTS[type](at), ...(current?.data ?? {}) } as unknown as Record<string, unknown>;
    const fields = compute(data as unknown as DataOf[T]);
    if (!fields || Object.keys(fields).length === 0) return;
    const problem = checkFields(type, fields as Record<string, unknown>);
    if (problem) throw new InvalidChange(problem);
    before = previousValues(data, fields as Record<string, unknown>);
    await db.records.put({ id, type, rev: current?.rev ?? 0, data: { ...data, ...fields } as unknown as StoredRecord['data'] });
    await db.outbox.add({ id, type, fields: fields as Record<string, unknown>, at });
  });
  if (Object.keys(before).length) scheduleSync();
  return before as Partial<DataOf[T]>;
}

export async function create<T extends RecordType>(type: T, fields: Partial<DataOf[T]>): Promise<string> {
  const id = newId();
  const now = Date.now();
  // Every field is sent on creation, so the record is complete on the server whatever arrives first.
  await change(type, id, { ...DEFAULTS[type](now), ...fields });
  return id;
}

/** What other screens keep on the device from the server: mail suggestions and calendar events. */
const SERVER_COPIES = ['kudo.mail', 'kudo.events'];

function clearServerCopies(): void {
  try {
    for (const key of SERVER_COPIES) localStorage.removeItem(key);
  } catch {
    /* storage is off: nothing was kept */
  }
}

export async function clearDevice(): Promise<void> {
  clearServerCopies();
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    await db.records.clear();
    await db.outbox.clear();
    await db.meta.clear();
  });
}

/**
 * For a device the server has signed out (signed out elsewhere, or the password changed): nothing of
 * the owner's stays readable on it. Changes not yet sent are the one exception; they and the tasks
 * they belong to are kept, so signing in again sends them rather than losing them.
 */
export async function clearSignedOutDevice(): Promise<void> {
  clearServerCopies();
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    if ((await db.outbox.count()) > 0) return;
    await db.records.clear();
    await db.meta.clear();
  });
}

// ---- Sync ----

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

let state: SyncState = 'idle';
let lastSynced: number | null = null;
let pendingCount = 0;
const listeners = new Set<() => void>();
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let onSignedOut: () => void = () => {};

function set(next: SyncState): void {
  state = next;
  listeners.forEach((l) => l());
}

export function syncStatus() {
  return { state, lastSynced, pendingCount };
}

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Sends soon, so a burst of typing becomes one request. */
export function scheduleSync(delay = 400): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

export type Transport = (body: { since: number; ops: OutboxOp[] }) => Promise<Response>;

const defaultTransport: Transport = (body) =>
  fetch('/api/sync', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

let transport: Transport = defaultTransport;

export function setTransport(next: Transport): void {
  transport = next;
}

async function countPending(): Promise<void> {
  pendingCount = await db.outbox.count();
}

async function runOnce(): Promise<boolean> {
  const since = ((await db.meta.get('since'))?.value as number | undefined) ?? 0;
  const batch = await db.outbox.orderBy('seq').limit(Math.min(200, MAX_OPS_PER_SYNC)).toArray();
  let res: Response;
  try {
    res = await transport({ since, ops: batch.map(({ seq: _seq, ...op }) => op) });
  } catch {
    set('offline');
    return false;
  }
  if (res.status === 401) {
    onSignedOut();
    set('error');
    return false;
  }
  if (res.status === 400) {
    // Changes saved by an older version of the app might break today's rules. Drop those, keep the rest.
    const bad = batch.filter((op) => checkFields(op.type, op.fields));
    if (bad.length) {
      console.warn('Dropped changes the server refuses', bad);
      await db.outbox.bulkDelete(bad.map((o) => o.seq!));
      return true;
    }
  }
  if (!res.ok) {
    set(res.status >= 502 && res.status <= 504 ? 'offline' : 'error');
    return false;
  }
  const body = (await res.json()) as SyncResponse;
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    if (batch.length) await db.outbox.bulkDelete(batch.map((o) => o.seq!));
    const left = await db.outbox.toArray();
    await db.records.bulkPut(body.records.map((r) => rebase(r, left)));
    await db.meta.put({ key: 'since', value: body.rev });
  });
  return body.more || (await db.outbox.count()) > 0;
}

export async function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    set('syncing');
    try {
      let more = true;
      let rounds = 0;
      while (more && rounds++ < 50) {
        more = await runOnce();
        if (state === 'offline' || state === 'error') break;
      }
      if (state === 'syncing') {
        lastSynced = Date.now();
        set('idle');
      }
    } catch (err) {
      console.error(err);
      set('error');
    } finally {
      await countPending();
      listeners.forEach((l) => l());
      running = null;
    }
    if (again) {
      again = false;
      await syncNow();
    }
  })();
  return running;
}

/** Starts background sync: now, on reconnecting, on returning to the app, and every 30 seconds. */
export function startSync(signedOut: () => void): () => void {
  onSignedOut = signedOut;
  const kick = () => void syncNow();
  const visible = () => document.visibilityState === 'visible' && kick();
  window.addEventListener('online', kick);
  window.addEventListener('focus', kick);
  document.addEventListener('visibilitychange', visible);
  const every = setInterval(kick, 30_000);
  kick();
  return () => {
    window.removeEventListener('online', kick);
    window.removeEventListener('focus', kick);
    document.removeEventListener('visibilitychange', visible);
    clearInterval(every);
    clearTimeout(timer);
  };
}
