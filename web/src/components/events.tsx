import { eventsOn, eventTimeText, fromYmd, upcomingTrips, type CalendarEvent } from '@kudo/shared';
import { addPackingList, skipTrip } from '../data/actions';
import { usePrefs, type Kind } from '../data/hooks';
import { Button, LinkButton } from './index';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function short(day: string): string {
  const d = fromYmd(day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function span(e: CalendarEvent): string {
  if (e.endDay === e.startDay) return short(e.startDay);
  const a = fromYmd(e.startDay);
  const b = fromYmd(e.endDay);
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}` : `${short(e.startDay)} – ${short(e.endDay)}`;
}

/** Calendar events for one day, read-only: they belong to Outlook or Google, not to Lelo. */
export function DayEvents({ events, day, compact, title }: { events: readonly CalendarEvent[]; day: string; compact?: boolean; title?: string }) {
  const list = eventsOn(events, day);
  if (!list.length) return null;
  const ul = (
    <ul className={compact ? 'events compact' : 'events'} aria-label="On your calendar">
      {list.map((e) => (
        <li key={`${e.id}:${day}`} className="event" title={e.location ? `${e.title}, ${e.location}` : e.title}>
          <span className="event-time num">{eventTimeText(e, day)}</span>
          <span className="event-title">{e.title}</span>
        </li>
      ))}
    </ul>
  );
  if (!title) return ul;
  return (
    <section className="events-section">
      <h2 className="events-head">{title}</h2>
      {ul}
    </section>
  );
}

/** A quiet offer when a trip is coming up: add a packing task due the day before. Adds nothing until accepted. */
export function TripPrompt({ events, today, kinds }: { events: readonly CalendarEvent[]; today: string; kinds: readonly Kind[] }) {
  const prefs = usePrefs();
  // Switching Trips off on Suggested stops this prompt too.
  const trip = prefs.muted.includes('trip') ? undefined : upcomingTrips(events, today, prefs.tripsHandled)[0];
  if (!trip) return null;
  return (
    <aside className="trip" aria-label="Trip on your calendar">
      <p>
        <b>{trip.title}</b> is on your calendar, {span(trip)}. Add a packing list due the day before you leave?
      </p>
      <div className="trip-actions">
        <Button variant="primary" onClick={() => void addPackingList(trip, prefs, kinds, today)}>
          Add packing list
        </Button>
        <LinkButton onClick={() => void skipTrip(trip, prefs)}>No thanks</LinkButton>
      </div>
    </aside>
  );
}
