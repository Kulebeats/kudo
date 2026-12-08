import { describe, expect, it } from 'vitest';
import { calendarSource, eventTimeText, eventsOn, packingItems, packingPlan, tripKey, upcomingTrips, type CalendarEvent } from './calendar.js';

const ev = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e1',
  calendarId: 'c1',
  title: 'Meeting',
  startDay: '2026-12-10',
  endDay: '2026-12-10',
  start: '09:00',
  end: '10:00',
  location: null,
  ...over,
});

describe('calendar helpers', () => {
  it('tells Outlook and Google links apart', () => {
    expect(calendarSource('https://outlook.office365.com/owa/calendar/x/calendar.ics')).toBe('outlook');
    expect(calendarSource('webcal://outlook.live.com/owa/calendar/x.ics')).toBe('outlook');
    expect(calendarSource('https://calendar.google.com/calendar/ical/x/basic.ics')).toBe('google');
    expect(calendarSource('https://example.org/cal.ics')).toBe('other');
  });

  it('lists a day with all-day events first, and words multi-day spans', () => {
    const trip = ev({ id: 't', title: 'Trip', startDay: '2026-12-09', endDay: '2026-12-12', start: null, end: null });
    const list = eventsOn([ev({}), trip, ev({ id: 'x', startDay: '2026-12-11', endDay: '2026-12-11' })], '2026-12-10');
    expect(list.map((e) => e.id)).toEqual(['t', 'e1']);
    expect(eventTimeText(list[1]!, '2026-12-10')).toBe('09:00–10:00');
    expect(eventTimeText(trip, '2026-12-10')).toBe('All day');
    const late = ev({ startDay: '2026-12-10', endDay: '2026-12-11', start: '22:00', end: '01:00' });
    expect(eventTimeText(late, '2026-12-10')).toBe('22:00');
    expect(eventTimeText(late, '2026-12-11')).toBe('Until 01:00');
  });

  it('finds trips in the next 30 days that have not been offered yet', () => {
    const coast = ev({ id: 'coast', title: 'Long weekend', startDay: '2026-12-14', endDay: '2026-12-17', start: null, end: null });
    const flight = ev({ id: 'f', title: 'Flight home', startDay: '2026-12-20', endDay: '2026-12-20' });
    const far = ev({ id: 'far', title: 'Trip', startDay: '2027-02-01', endDay: '2027-02-03' });
    const past = ev({ id: 'past', title: 'Trip', startDay: '2026-12-01', endDay: '2026-12-09' });
    const all = [flight, ev({}), coast, far, past];
    expect(upcomingTrips(all, '2026-12-08', []).map((e) => e.id)).toEqual(['coast', 'f']);
    expect(upcomingTrips(all, '2026-12-08', [tripKey(coast)]).map((e) => e.id)).toEqual(['f']);
  });

  it('reads the packing list into steps', () => {
    expect(packingItems('  Passport\n\n- Charger\n* charger\n• Snacks  \n')).toEqual(['Passport', 'Charger', 'Snacks']);
    expect(packingItems(Array.from({ length: 150 }, (_, i) => `Item ${i}`).join('\n'))).toHaveLength(100);
  });

  it('plans packing for the day before, or today when the trip is that close', () => {
    expect(packingPlan({ startDay: '2026-12-14' }, '2026-12-08')).toEqual({ day: '2026-12-13', deadline: '2026-12-13' });
    expect(packingPlan({ startDay: '2026-12-09' }, '2026-12-08')).toEqual({ day: '2026-12-08', deadline: '2026-12-08' });
    expect(packingPlan({ startDay: '2026-12-08' }, '2026-12-08')).toEqual({ day: '2026-12-08', deadline: '2026-12-08' });
  });
});
