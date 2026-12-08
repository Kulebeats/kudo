import { useEffect, useState } from 'react';
import { addDays, type CalendarEvent, type CalendarInfo } from '@kudo/shared';
import { api } from '../lib/api';

/**
 * Calendar events for a stretch of days. The last answer is kept on the device, so events still show
 * with no connection; the server is asked again every 15 minutes and whenever a calendar changes.
 */
const KEY = 'kudo.events';
const CHANGED = 'kudo:calendars-changed';
const EVERY_MS = 15 * 60_000;

interface Saved {
  from: string;
  to: string;
  events: CalendarEvent[];
  calendars: CalendarInfo[];
}

function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

/** Tell every screen that reads events to ask again (after adding, switching or removing a calendar). */
export function calendarsChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * Every screen asks for the same stretch (five weeks back, four months ahead, the span the server
 * reads), so one saved copy serves them all. Screens pick their own days from it.
 */
export function useEvents(today: string): { events: CalendarEvent[]; calendars: CalendarInfo[] } {
  const from = addDays(today, -35);
  const to = addDays(today, 120);
  const [saved, setSaved] = useState<Saved | null>(readSaved);

  useEffect(() => {
    let live = true;
    const load = () =>
      api.events(from, to).then(
        (r) => {
          if (!live) return;
          const next = { from, to, ...r };
          setSaved(next);
          try {
            localStorage.setItem(KEY, JSON.stringify(next));
          } catch {
            /* full storage: events are still shown until the page closes */
          }
        },
        () => undefined,
      );
    void load();
    const timer = setInterval(load, EVERY_MS);
    window.addEventListener(CHANGED, load);
    window.addEventListener('online', load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener(CHANGED, load);
      window.removeEventListener('online', load);
    };
  }, [from, to]);

  return { events: saved?.events ?? [], calendars: saved?.calendars ?? [] };
}
