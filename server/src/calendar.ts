import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import ICAL from 'ical.js';
import {
  calendarSource,
  DEFAULTS,
  localMoment,
  PREFS_ID,
  type CalendarEvent,
  type CalendarEventsResponse,
  type CalendarInfo,
  type PrefsData,
} from '@kudo/shared';
import type { Db } from './db/client.js';
import { calendars, records } from './db/schema.js';
import { BadStatus, fetchPublicText, NotPublic, TooLarge } from './publicFetch.js';

/** Reads a calendar link. Swappable in tests, so they never go out to the internet. */
export type FetchText = (url: string) => Promise<string>;

const MAX_BYTES = 5 * 1024 * 1024;
const STALE_MS = 15 * 60_000;
const DAY_MS = 86_400_000;

export class BadCalendar extends Error {}

/** Only links on the public internet are read; one that leads to this server or its private network is refused. */
export const fetchText: FetchText = async (url) => {
  try {
    return await fetchPublicText(url, { timeoutMs: 15_000, maxBytes: MAX_BYTES, headers: { Accept: 'text/calendar, */*' } });
  } catch (err) {
    if (err instanceof BadStatus) throw new BadCalendar(`The calendar answered ${err.status}.`);
    if (err instanceof TooLarge) throw new BadCalendar('The calendar is too large to read.');
    if (err instanceof NotPublic) throw new BadCalendar('That link doesn’t lead to a calendar on the internet.');
    throw err;
  }
};

/** Reads a body up to a size, and stops reading (rather than buffering it all) once it is past it. */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<string> {
  if (!body) return '';
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new BadCalendar('The calendar is too large to read.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Accepts https:// and webcal:// links (webcal is https under another name). */
export function readCalendarLink(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim().length === 0) throw new BadCalendar('Paste the calendar’s private link.');
  const link = raw.trim().replace(/^webcals?:\/\//i, 'https://');
  if (link.length > 2000) throw new BadCalendar('That link is too long.');
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new BadCalendar('That isn’t a link.');
  }
  if (url.protocol !== 'https:') throw new BadCalendar('The link must start with https:// or webcal://.');
  return url.toString();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A calendar time as a day and minute in the owner's time zone. Floating times are read as already local. */
function toLocal(t: ICAL.Time, timeZone: string): { day: string; time: string | null } {
  if (t.isDate) return { day: `${t.year}-${pad(t.month)}-${pad(t.day)}`, time: null };
  const tzid = t.zone?.tzid;
  if (!tzid || tzid === 'floating') return { day: `${t.year}-${pad(t.month)}-${pad(t.day)}`, time: `${pad(t.hour)}:${pad(t.minute)}` };
  const m = localMoment(t.toUnixTime() * 1000, timeZone);
  return { day: m.day, time: m.time };
}

function prevDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * The events of an ICS file between two moments, recurring ones expanded, in the owner's time zone.
 * Cancelled events and cancelled occurrences are left out.
 */
export function parseIcs(text: string, calendarId: string, window: { from: number; to: number }, timeZone: string): CalendarEvent[] {
  let root: ICAL.Component;
  try {
    root = new ICAL.Component(ICAL.parse(text));
  } catch {
    throw new BadCalendar('That link doesn’t lead to a calendar (ICS) file.');
  }
  if (root.name !== 'vcalendar') throw new BadCalendar('That link doesn’t lead to a calendar (ICS) file.');
  for (const vtz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(vtz);

  const all = root.getAllSubcomponents('vevent').map((v) => new ICAL.Event(v));
  const masters = new Map<string, ICAL.Event>();
  for (const e of all) if (!e.isRecurrenceException()) masters.set(e.uid, e);
  for (const e of all) if (e.isRecurrenceException()) masters.get(e.uid)?.relateException(e);

  const out: CalendarEvent[] = [];
  const add = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, id: string) => {
    if (String(item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return;
    const s = toLocal(start, timeZone);
    const e = end ? toLocal(end, timeZone) : s;
    let endTime = e.time;
    let endDay = e.day;
    if (s.time === null) {
      // All-day: the end date is the day after the last day.
      endDay = end && e.day > s.day ? prevDay(e.day) : s.day;
      endTime = null;
    } else if (e.time === '00:00' && e.day > s.day) {
      endDay = prevDay(e.day);
      endTime = '24:00';
    }
    out.push({
      id: id.slice(0, 300),
      calendarId,
      title: (item.summary || 'Busy').slice(0, 300),
      startDay: s.day,
      endDay: endDay < s.day ? s.day : endDay,
      start: s.time,
      end: s.time === null ? null : endTime,
      location: item.location ? String(item.location).slice(0, 300) : null,
    });
  };

  for (const e of masters.values()) {
    if (!e.startDate) continue;
    if (e.isRecurring()) {
      const it = e.iterator();
      // Only occurrences inside the window count toward the limit, so a series that began years
      // ago still reaches today. The step limit only guards against a runaway rule.
      let kept = 0;
      for (let steps = 0, next = it.next(); next && kept < 5000 && steps < 200_000; steps++, next = it.next()) {
        if (next.toUnixTime() * 1000 > window.to) break;
        const d = e.getOccurrenceDetails(next);
        if ((d.endDate ?? d.startDate).toUnixTime() * 1000 < window.from) continue;
        kept++;
        add(d.item, d.startDate, d.endDate, `${e.uid}:${d.recurrenceId.toString()}`);
      }
    } else {
      const end = e.endDate ?? e.startDate;
      if (e.startDate.toUnixTime() * 1000 > window.to || end.toUnixTime() * 1000 < window.from) continue;
      add(e, e.startDate, end, e.uid);
    }
  }
  return out;
}

export async function ownerTimeZone(db: Db): Promise<string> {
  const rows = await db.select().from(records).where(eq(records.id, PREFS_ID));
  return ({ ...DEFAULTS.prefs(0), ...(rows[0]?.data ?? {}) } as PrefsData).timeZone;
}

interface Cached {
  at: number;
  events: CalendarEvent[];
  error: string | null;
}

/** Reads calendars and keeps their events for 15 minutes, a month back and four months ahead. */
export class Calendars {
  private cache = new Map<string, Cached>();
  private loading = new Map<string, Promise<void>>();

  constructor(
    private db: Db,
    private fetch: FetchText = fetchText,
    private now: () => number = Date.now,
  ) {}

  private window() {
    const t = this.now();
    return { from: t - 35 * DAY_MS, to: t + 130 * DAY_MS };
  }

  private async read(id: string, url: string, timeZone: string): Promise<void> {
    try {
      const events = parseIcs(await this.fetch(url), id, this.window(), timeZone);
      this.cache.set(id, { at: this.now(), events, error: null });
    } catch (err) {
      const message = err instanceof BadCalendar ? err.message : 'Lelo couldn’t reach this calendar.';
      const old = this.cache.get(id);
      // Keep the last good events; only the error is new.
      this.cache.set(id, { at: this.now(), events: old?.events ?? [], error: message });
    }
  }

  private refresh(id: string, url: string, timeZone: string): Promise<void> {
    let p = this.loading.get(id);
    if (!p) {
      p = this.read(id, url, timeZone).finally(() => this.loading.delete(id));
      this.loading.set(id, p);
    }
    return p;
  }

  private info(row: typeof calendars.$inferSelect): CalendarInfo {
    const c = this.cache.get(row.id);
    return { id: row.id, name: row.name, source: row.source as CalendarInfo['source'], enabled: row.enabled, fetchedAt: c?.at ?? null, error: c?.error ?? null };
  }

  async list(): Promise<CalendarInfo[]> {
    const rows = await this.db.select().from(calendars).orderBy(asc(calendars.createdAt));
    return rows.map((r) => this.info(r));
  }

  /** Adds a calendar only once its link has been read successfully. */
  async add(name: unknown, link: unknown): Promise<CalendarInfo> {
    const url = readCalendarLink(link);
    const title = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : null;
    const timeZone = await ownerTimeZone(this.db);
    const id = randomUUID();
    const events = parseIcs(await this.fetch(url).catch((err: unknown) => {
      throw err instanceof BadCalendar ? err : new BadCalendar('Lelo couldn’t open that link. Check it and try again.');
    }), id, this.window(), timeZone);
    const source = calendarSource(url);
    const [row] = await this.db
      .insert(calendars)
      .values({ id, name: title ?? (source === 'google' ? 'Google calendar' : source === 'outlook' ? 'Outlook calendar' : 'Calendar'), url, source })
      .returning();
    this.cache.set(id, { at: this.now(), events, error: null });
    return this.info(row!);
  }

  async update(id: string, fields: { enabled?: unknown; name?: unknown }): Promise<CalendarInfo | null> {
    const set: Partial<typeof calendars.$inferInsert> = {};
    if (typeof fields.enabled === 'boolean') set.enabled = fields.enabled;
    if (typeof fields.name === 'string' && fields.name.trim()) set.name = fields.name.trim().slice(0, 60);
    if (!Object.keys(set).length) throw new BadCalendar('Nothing to change.');
    const [row] = await this.db.update(calendars).set(set).where(eq(calendars.id, id)).returning();
    return row ? this.info(row) : null;
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(calendars).where(eq(calendars.id, id));
    this.cache.delete(id);
  }

  /** Events from the switched-on calendars that touch the days asked for. Stale calendars are read again first. */
  async events(fromDay: string, toDay: string): Promise<CalendarEventsResponse> {
    const rows = await this.db.select().from(calendars).orderBy(asc(calendars.createdAt));
    const on = rows.filter((r) => r.enabled);
    const stale = on.filter((r) => {
      const c = this.cache.get(r.id);
      return !c || this.now() - c.at > STALE_MS;
    });
    if (stale.length) {
      const timeZone = await ownerTimeZone(this.db);
      await Promise.all(stale.map((r) => this.refresh(r.id, r.url, timeZone)));
    }
    const events = on
      .flatMap((r) => this.cache.get(r.id)?.events ?? [])
      .filter((e) => e.endDay >= fromDay && e.startDay <= toDay)
      .sort((a, b) => a.startDay.localeCompare(b.startDay) || (a.start ?? '').localeCompare(b.start ?? ''));
    return { events, calendars: rows.map((r) => this.info(r)) };
  }
}
