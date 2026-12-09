import { addDays, type Ymd } from './dates.js';

/** Where a calendar comes from, read from its link. */
export type CalendarSource = 'outlook' | 'google' | 'other';

/** A calendar Lelo reads, as the app sees it. The private link stays on the server. */
export interface CalendarInfo {
  id: string;
  name: string;
  source: CalendarSource;
  enabled: boolean;
  /** When the server last read it (ms), or null before the first read. */
  fetchedAt: number | null;
  /** Why the last read failed, if it did. */
  error: string | null;
}

/**
 * One event on one day range, in the owner's time zone. `start` and `end` are "HH:MM" for timed
 * events and null for all-day ones. `endDay` is the last day it covers (inclusive).
 */
export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  startDay: Ymd;
  endDay: Ymd;
  start: string | null;
  end: string | null;
  location: string | null;
}

export interface CalendarEventsResponse {
  events: CalendarEvent[];
  calendars: CalendarInfo[];
}

export function calendarSource(url: string): CalendarSource {
  const host = /^(?:https?|webcal):\/\/([^/:?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? '';
  if (/(^|\.)outlook\.(office365|office|live)\.com$/.test(host) || host.endsWith('.outlook.com')) return 'outlook';
  if (host === 'calendar.google.com') return 'google';
  return 'other';
}

export const CALENDAR_SOURCE_NAME: Record<CalendarSource, string> = { outlook: 'Outlook', google: 'Google', other: 'Calendar' };

/** Does the event touch this day? */
export const onDay = (e: Pick<CalendarEvent, 'startDay' | 'endDay'>, day: Ymd): boolean => e.startDay <= day && e.endDay >= day;

/** Events for one day: all-day ones first, then by start time. */
export function eventsOn(events: readonly CalendarEvent[], day: Ymd): CalendarEvent[] {
  return events
    .filter((e) => onDay(e, day))
    .sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.title.localeCompare(b.title));
}

/** "09:00–10:30", "All day", "From Mon" for a later day of a multi-day event. */
export function eventTimeText(e: CalendarEvent, day: Ymd): string {
  if (e.startDay < day) return e.endDay > day || e.end === null ? 'All day' : `Until ${e.end}`;
  if (e.start === null) return 'All day';
  return e.end && e.endDay === e.startDay ? `${e.start}–${e.end}` : e.start;
}

const TRIP_WORDS = /\b(trip|travel|flight|fly|holiday|vacation|leave|conference|visit to|journey|safari)\b/i;

/**
 * A trip, for the packing-list prompt: an event that spans more than one day, or whose title reads
 * like travel. Only ones starting today or within the next 30 days.
 */
export function upcomingTrips(events: readonly CalendarEvent[], today: Ymd, handled: readonly string[]): CalendarEvent[] {
  const limit = addDays(today, 30);
  const seen = new Set(handled);
  return events
    .filter((e) => e.startDay >= today && e.startDay <= limit)
    .filter((e) => e.endDay > e.startDay || TRIP_WORDS.test(e.title))
    .filter((e) => !seen.has(tripKey(e)))
    .sort((a, b) => a.startDay.localeCompare(b.startDay));
}

export const tripKey = (e: Pick<CalendarEvent, 'id' | 'startDay'>): string => `${e.id}@${e.startDay}`.slice(0, 300);

/** The packing list's lines as step titles: trimmed, blanks and repeats dropped, at most 100. */
export function packingItems(list: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list.split('\n')) {
    const line = raw.replace(/^[\s\-*•]+/, '').trim().slice(0, 500);
    if (!line || seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    out.push(line);
    if (out.length === 100) break;
  }
  return out;
}

/**
 * The plan fields of a trip's packing task: due the day before it starts, planned for that day
 * (or today, when the trip starts tomorrow or today).
 */
export function packingPlan(trip: Pick<CalendarEvent, 'startDay'>, today: Ymd): { day: Ymd; deadline: Ymd } {
  const before = addDays(trip.startDay, -1);
  const deadline = before >= today ? before : trip.startDay;
  return { day: deadline > today ? deadline : today, deadline };
}
