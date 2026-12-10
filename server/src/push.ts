import { inArray, lt, sql } from 'drizzle-orm';
import { generateVAPIDKeys, sendNotification, WebPushError } from 'web-push';
import {
  DEFAULTS,
  defaultPlan,
  dueAlerts,
  localMoment,
  PLAN_ID,
  PREFS_ID,
  type Alert,
  type PlanData,
  type PrefsData,
  type TaskData,
} from '@kudo/shared';
import type { Db } from './db/client.js';
import { pushDevices, pushSent, records, serverValues } from './db/schema.js';
import { open, seal } from './secrets.js';

export interface PushKeys {
  publicKey: string;
  privateKey: string;
}

/** What a notification carries. The service worker on the device shows it. */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Sends one message to one device. `gone` means the device has turned notifications off for good. */
export type Sender = (device: Device, message: PushMessage, keys: PushKeys, subject: string) => Promise<{ gone: boolean }>;

const KEYS = 'vapid';
const SUBJECT = 'push_subject';
const DEFAULT_SUBJECT = 'mailto:kudo@example.invalid';

async function readValue(db: Db, name: string): Promise<string | undefined> {
  const rows = await db.select().from(serverValues).where(inArray(serverValues.name, [name]));
  return rows[0]?.value;
}

/** The key pair that signs notifications. Made once, on first use, and kept in the database. */
export async function pushKeys(db: Db): Promise<PushKeys> {
  const saved = await readValue(db, KEYS);
  if (saved) return JSON.parse(open(saved)) as PushKeys;
  const fresh = generateVAPIDKeys();
  await db.insert(serverValues).values({ name: KEYS, value: seal(JSON.stringify(fresh)) }).onConflictDoNothing();
  // Another start may have saved its pair first; everyone uses the one that was kept.
  return JSON.parse(open((await readValue(db, KEYS))!)) as PushKeys;
}

/** The contact the push services see: the site's own address once a device has signed up over HTTPS. */
export async function pushSubject(db: Db): Promise<string> {
  return (await readValue(db, SUBJECT)) ?? DEFAULT_SUBJECT;
}

export async function rememberSubject(db: Db, origin: string | undefined): Promise<void> {
  if (!origin?.startsWith('https://')) return;
  await db
    .insert(serverValues)
    .values({ name: SUBJECT, value: origin })
    .onConflictDoUpdate({ target: serverValues.name, set: { value: origin, updatedAt: new Date() } });
}

export class BadSubscription extends Error {}

const b64url = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max && /^[A-Za-z0-9_-]+=*$/.test(v);

/** Checks the subscription a browser handed over. */
export function readSubscription(body: unknown): Device {
  const b = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  const endpoint = b?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 2000) throw new BadSubscription('The subscription has no endpoint.');
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new BadSubscription('The endpoint is not an address.');
  }
  if (url.protocol !== 'https:') throw new BadSubscription('The endpoint must use HTTPS.');
  if (!b64url(b?.keys?.p256dh, 200) || !b64url(b?.keys?.auth, 100)) throw new BadSubscription('The subscription keys are missing.');
  return { endpoint, p256dh: b!.keys!.p256dh as string, auth: b!.keys!.auth as string };
}

/** Saves a device under the session that signed it up; when that session ends, the row goes with it. */
export async function saveDevice(db: Db, device: Device, sessionId: string, userAgent: string | undefined): Promise<void> {
  await db
    .insert(pushDevices)
    .values({ ...device, sessionId, userAgent: userAgent?.slice(0, 300) ?? null })
    .onConflictDoUpdate({ target: pushDevices.endpoint, set: { p256dh: device.p256dh, auth: device.auth, sessionId } });
}

export async function removeDevice(db: Db, endpoint: string): Promise<void> {
  await db.delete(pushDevices).where(inArray(pushDevices.endpoint, [endpoint]));
}

/** The real sender. A 404 or 410 from the push service means the subscription has ended. */
export const webPushSender: Sender = async (device, message, keys, subject) => {
  try {
    await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(message), {
      vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
      // A reminder that arrives a day late is no use; the push service may drop it after 12 hours.
      TTL: 12 * 60 * 60,
      urgency: 'high',
    });
    return { gone: false };
  } catch (err) {
    if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) return { gone: true };
    throw err;
  }
};

/** Sends to every signed-up device, or only to the listed ones. Returns how many it reached. */
export async function sendToDevices(db: Db, message: PushMessage, sender: Sender, only?: readonly string[]): Promise<number> {
  const devices = only ? await db.select().from(pushDevices).where(inArray(pushDevices.endpoint, [...only])) : await db.select().from(pushDevices);
  if (!devices.length) return 0;
  const keys = await pushKeys(db);
  const subject = await pushSubject(db);
  let sent = 0;
  for (const d of devices) {
    try {
      const { gone } = await sender(d, message, keys, subject);
      if (gone) {
        await removeDevice(db, d.endpoint);
        continue;
      }
      sent++;
      await db.update(pushDevices).set({ lastSentAt: new Date() }).where(inArray(pushDevices.endpoint, [d.endpoint]));
    } catch (err) {
      console.error('Push failed for one device:', err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

export type TestResult = { ok: true } | { ok: false; reason: 'unknown' | 'gone' } | { ok: false; reason: 'refused'; status: number | null; detail: string };

/** Sends the test to one device and says plainly what happened, so a silent failure can be told apart. */
export async function sendTest(db: Db, endpoint: string, message: PushMessage, sender: Sender): Promise<TestResult> {
  const [device] = await db.select().from(pushDevices).where(inArray(pushDevices.endpoint, [endpoint]));
  if (!device) return { ok: false, reason: 'unknown' };
  try {
    const { gone } = await sender(device, message, await pushKeys(db), await pushSubject(db));
    if (gone) {
      await removeDevice(db, endpoint);
      return { ok: false, reason: 'gone' };
    }
    await db.update(pushDevices).set({ lastSentAt: new Date() }).where(inArray(pushDevices.endpoint, [endpoint]));
    return { ok: true };
  } catch (err) {
    const status = err instanceof WebPushError ? err.statusCode : null;
    const detail = (err instanceof WebPushError ? err.body : err instanceof Error ? err.message : String(err)).slice(0, 300);
    console.error(`Test push failed (${status ?? 'no answer'}):`, detail);
    return { ok: false, reason: 'refused', status, detail };
  }
}

/** Tasks, reminder settings and the plan, read from the synced records. */
export async function loadReminderState(db: Db, now: number): Promise<{ tasks: (TaskData & { id: string })[]; prefs: PrefsData; plan: PlanData }> {
  const rows = await db
    .select()
    .from(records)
    .where(inArray(records.type, ['task', 'prefs', 'plan']));
  const prefsRow = rows.find((r) => r.type === 'prefs' && r.id === PREFS_ID);
  const prefs = { ...DEFAULTS.prefs(now), ...(prefsRow?.data ?? {}) } as PrefsData;
  const planRow = rows.find((r) => r.type === 'plan' && r.id === PLAN_ID);
  const planData = planRow ? ({ ...DEFAULTS.plan(now), ...planRow.data } as PlanData) : null;
  const plan = planData && !planData.deleted ? planData : defaultPlan(localMoment(now, prefs.timeZone).day);
  const tasks = rows
    .filter((r) => r.type === 'task')
    .map((r) => ({ ...DEFAULTS.task(now), ...r.data, id: r.id }) as TaskData & { id: string })
    .filter((t) => !t.deleted);
  return { tasks, prefs, plan };
}

const toMessage = (a: Alert): PushMessage => ({ title: a.title, body: a.body, url: a.url, tag: a.key });

/**
 * Looks each minute for alerts that fell due since the last look and sends each one once. The sent
 * keys are kept in the database, so a restart neither repeats an alert nor, within ten minutes, misses one.
 */
export function startReminders(db: Db, options: { sender?: Sender; now?: () => number; everyMs?: number } = {}) {
  const sender = options.sender ?? webPushSender;
  const now = options.now ?? Date.now;
  let last = now() - 10 * 60_000;
  let running = false;
  let lastCleanup = 0;

  async function tick(): Promise<Alert[]> {
    if (running) return [];
    running = true;
    try {
      const t = now();
      const state = await loadReminderState(db, t);
      const alerts = dueAlerts({ ...state, from: localMoment(last, state.prefs.timeZone), to: localMoment(t, state.prefs.timeZone) });
      last = t;
      const sent: Alert[] = [];
      for (const a of alerts) {
        const claimed = await db.insert(pushSent).values({ key: a.key }).onConflictDoNothing().returning({ key: pushSent.key });
        if (!claimed.length) continue;
        await sendToDevices(db, toMessage(a), sender);
        sent.push(a);
      }
      if (t - lastCleanup > 24 * 60 * 60_000) {
        lastCleanup = t;
        await db.delete(pushSent).where(lt(pushSent.sentAt, sql`now() - interval '40 days'`));
      }
      return sent;
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void tick().catch((err) => console.error('Reminder check failed:', err)), options.everyMs ?? 60_000);
  timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}
