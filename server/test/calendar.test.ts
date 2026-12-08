import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { upcomingTrips } from '@kudo/shared';
import { ensureAccount } from '../src/auth/account.js';
import { createApp } from '../src/app.js';
import { BadCalendar, Calendars, parseIcs, readCalendarLink, readCapped, type FetchText } from '../src/calendar.js';
import type { Config } from '../src/config.js';
import { connect, runMigrations, type Database } from '../src/db/client.js';

// Invented calendars. The links are never fetched: the tests hand the files over directly.
const OUTLOOK = readFileSync(new URL('./fixtures/outlook.ics', import.meta.url), 'utf8');
const GOOGLE = readFileSync(new URL('./fixtures/google.ics', import.meta.url), 'utf8');
const LINKS: Record<string, string> = {
  'https://outlook.office365.com/owa/calendar/test/reachcalendar.ics': OUTLOOK,
  'https://calendar.google.com/calendar/ical/test/basic.ics': GOOGLE,
};
const fakeFetch: FetchText = async (url) => {
  const text = LINKS[url];
  if (!text) throw new Error('not found');
  return text;
};

const PASSWORD = 'correct horse battery';
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_test';
const config: Config = { version: '0.0.0-test', port: 0, databaseUrl: DATABASE_URL, trustProxy: 0, webDir: '', initialPassword: PASSWORD, sessionDays: 180 };
const window = { from: Date.UTC(2026, 10, 1), to: Date.UTC(2027, 1, 1) };

describe('readCapped', () => {
  const stream = (parts: string[]) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(new TextEncoder().encode(p));
        c.close();
      },
    });
  it('reads a body under the limit and stops on one over it', async () => {
    await expect(readCapped(stream(['BEGIN:', 'VCALENDAR']), 100)).resolves.toBe('BEGIN:VCALENDAR');
    await expect(readCapped(stream(['x'.repeat(60), 'x'.repeat(60)]), 100)).rejects.toBeInstanceOf(BadCalendar);
  });
});

describe('parseIcs', () => {
  const events = parseIcs(OUTLOOK, 'c1', window, 'Africa/Lusaka');
  const titles = (day: string) => events.filter((e) => e.startDay <= day && e.endDay >= day).map((e) => `${e.start ?? 'all day'} ${e.title}`);

  it('reaches today in a daily series that began years ago', () => {
    const old = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Test//EN',
      'BEGIN:VEVENT',
      'UID:old-daily@test',
      'DTSTART:20100104T070000Z',
      'DTEND:20100104T071500Z',
      'RRULE:FREQ=DAILY',
      'SUMMARY:Morning check-in',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const got = parseIcs(old, 'c1', window, 'Africa/Lusaka');
    expect(got.some((e) => e.startDay === '2026-12-08' && e.start === '09:00')).toBe(true);
  });

  it('expands a weekly meeting, skipping excluded days and moving an exception', () => {
    expect(titles('2026-12-07')).toEqual(['09:00 Team stand-up']);
    expect(titles('2026-12-09')).toEqual([]);
    expect(titles('2026-12-14')).toContain('11:00 Team stand-up (moved)');
    expect(events.filter((e) => e.title.startsWith('Team stand-up'))).toHaveLength(5);
  });

  it('keeps all-day events to their last day and drops cancelled ones', () => {
    const trip = events.find((e) => e.title === 'Trip to the coast')!;
    expect(trip).toMatchObject({ startDay: '2026-12-14', endDay: '2026-12-17', start: null, end: null });
    expect(events.some((e) => e.title === 'Cancelled lunch')).toBe(false);
  });

  it('moves UTC times into the owner’s time zone, across midnight too', () => {
    const g = parseIcs(GOOGLE, 'c2', window, 'Africa/Lusaka');
    expect(g.find((e) => e.title === 'Dentist')).toMatchObject({ startDay: '2026-12-10', start: '10:00', end: '11:00', location: 'Main Street clinic' });
    expect(g.find((e) => e.title === 'Late call')).toMatchObject({ startDay: '2026-12-11', start: '23:00', endDay: '2026-12-11', end: '24:00' });
  });

  it('spots the trip for the packing list', () => {
    expect(upcomingTrips(events, '2026-12-08', []).map((e) => e.title)).toEqual(['Trip to the coast']);
    expect(upcomingTrips(events, '2026-12-08', ['trip-1@2026-12-14'])).toEqual([]);
  });

  it('refuses what is not a calendar', () => {
    expect(() => parseIcs('<html>nope</html>', 'c', window, 'Africa/Lusaka')).toThrow(/calendar/);
  });
});

describe('readCalendarLink', () => {
  it('takes https and webcal links only', () => {
    expect(readCalendarLink('webcal://calendar.google.com/x.ics')).toBe('https://calendar.google.com/x.ics');
    expect(() => readCalendarLink('http://example.test/x.ics')).toThrow();
    expect(() => readCalendarLink('file:///etc/passwd')).toThrow();
  });
});

describe('calendar API', () => {
  let database: Database;
  const now = Date.UTC(2026, 11, 8, 8);

  beforeAll(async () => {
    database = connect(DATABASE_URL);
    await runMigrations(database.db);
  });
  beforeEach(async () => {
    await database.db.execute(sql`truncate table sessions, users restart identity cascade`);
    await database.db.execute(sql`truncate table calendars`);
    await ensureAccount(database.db, PASSWORD);
  });
  afterAll(async () => {
    await database.pool.end();
  });

  async function signedIn() {
    const app = createApp(config, database.db, { calendars: new Calendars(database.db, fakeFetch, () => now) });
    const agent = request.agent(app);
    await agent.post('/api/login').send({ password: PASSWORD }).expect(200);
    return agent;
  }

  it('adds calendars, hides their links and serves their events', async () => {
    const agent = await signedIn();
    const added = await agent.post('/api/calendars').send({ url: 'https://outlook.office365.com/owa/calendar/test/reachcalendar.ics' }).expect(201);
    expect(added.body).toMatchObject({ name: 'Outlook calendar', source: 'outlook', enabled: true });
    await agent.post('/api/calendars').send({ name: 'Family', url: 'https://calendar.google.com/calendar/ical/test/basic.ics' }).expect(201);
    const list = await agent.get('/api/calendars').expect(200);
    expect(JSON.stringify(list.body)).not.toContain('reachcalendar');
    const res = await agent.get('/api/calendar/events?from=2026-12-10&to=2026-12-10').expect(200);
    expect(res.body.events.map((e: { title: string }) => e.title)).toEqual(['Dentist']);
  });

  it('refuses a link it cannot read, and leaves nothing behind', async () => {
    const agent = await signedIn();
    await agent.post('/api/calendars').send({ url: 'https://example.test/missing.ics' }).expect(400);
    expect((await agent.get('/api/calendars').expect(200)).body).toEqual([]);
  });

  it('leaves out a switched-off calendar, and removes one', async () => {
    const agent = await signedIn();
    const { body } = await agent.post('/api/calendars').send({ url: 'https://calendar.google.com/calendar/ical/test/basic.ics' }).expect(201);
    await agent.post(`/api/calendars/${body.id}`).send({ enabled: false }).expect(200);
    expect((await agent.get('/api/calendar/events?from=2026-12-01&to=2026-12-31').expect(200)).body.events).toEqual([]);
    await agent.post(`/api/calendars/${body.id}/remove`).expect(204);
    expect((await agent.get('/api/calendars').expect(200)).body).toEqual([]);
  });
});
