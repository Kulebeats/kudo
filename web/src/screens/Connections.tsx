import { useEffect, useState, type FormEvent } from 'react';
import { CALENDAR_SOURCE_NAME, type CalendarInfo } from '@kudo/shared';
import { Button, Switch } from '../components';
import { calendarsChanged } from '../data/calendar';
import { api } from '../lib/api';

function ago(ms: number | null): string {
  if (ms === null) return 'not read yet';
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return 'updated just now';
  if (min < 60) return `updated ${min} min ago`;
  return `updated ${Math.round(min / 60)} h ago`;
}

/** Calendars Lelo reads. Each is added by its private link, which stays on the server. */
export function Connections() {
  const [list, setList] = useState<CalendarInfo[] | null>(null);
  const [error, setError] = useState<string>();
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let live = true;
    api.calendars().then(
      (l) => live && setList(l),
      (err: unknown) => live && (setList([]), setError(err instanceof Error ? err.message : 'Calendars could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, []);

  const replace = (c: CalendarInfo) => setList((l) => (l ?? []).map((x) => (x.id === c.id ? c : x)));

  async function add(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setAdding(true);
    try {
      const c = await api.addCalendar(name, link);
      setList((l) => [...(l ?? []), c]);
      setName('');
      setLink('');
      calendarsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The calendar could not be added.');
    } finally {
      setAdding(false);
    }
  }

  async function toggle(c: CalendarInfo, enabled: boolean) {
    setError(undefined);
    try {
      replace(await api.updateCalendar(c.id, { enabled }));
      calendarsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The calendar could not be changed.');
    }
  }

  async function remove(c: CalendarInfo) {
    setError(undefined);
    try {
      await api.removeCalendar(c.id);
      setList((l) => (l ?? []).filter((x) => x.id !== c.id));
      calendarsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The calendar could not be removed.');
    }
  }

  return (
    <div className="narrow">
      <section className="section" aria-labelledby="con-cal" style={{ marginTop: 0 }}>
        <h2 className="h2" id="con-cal">
          Calendars
        </h2>
        <div className="rows">
          {list?.map((c) => (
            <div className="row cal-row" key={c.id}>
              <span className="grow">
                {c.name}
                <span className={c.error ? 'cap row-note late' : 'cap row-note'}>
                  {CALENDAR_SOURCE_NAME[c.source]}, {c.error ?? ago(c.fetchedAt)}
                </span>
              </span>
              <Switch label={`Show ${c.name}`} checked={c.enabled} onChange={(on) => void toggle(c, on)} />
              <button type="button" className="link" onClick={() => void remove(c)} aria-label={`Remove ${c.name}`}>
                Remove
              </button>
            </div>
          ))}
          {list && list.length === 0 && (
            <div className="row">
              <span className="grow cap">No calendars yet. Add one below and its events show in the plan.</span>
            </div>
          )}
        </div>

        <form className="cal-add" onSubmit={(e) => void add(e)}>
          <h3 className="cal-add-head">Add a calendar</h3>
          <label htmlFor="cal-link">Private link (ICS)</label>
          <input id="cal-link" type="url" inputMode="url" required placeholder="https://… or webcal://…" value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" />
          <label htmlFor="cal-name">Name (optional)</label>
          <input id="cal-name" type="text" maxLength={60} placeholder="Work, Family…" value={name} onChange={(e) => setName(e.target.value)} />
          <div>
            <Button type="submit" variant="primary" disabled={adding || !link.trim()}>
              {adding ? 'Reading the calendar…' : 'Add calendar'}
            </Button>
          </div>
        </form>
        {error && (
          <p className="cap section-note error" role="alert">
            {error}
          </p>
        )}
        <div className="cap section-note cal-help">
          <p>
            <b>Outlook:</b> in Outlook on the web, open Settings, then Calendar, then Shared calendars. Under “Publish a calendar”, pick the calendar and
            “Can view all details”, choose Publish, and copy the ICS link.
          </p>
          <p>
            <b>Google:</b> in Google Calendar on a computer, open Settings, pick the calendar under “Settings for my calendars”, go to “Integrate calendar”
            and copy the “Secret address in iCal format”.
          </p>
          <p>Lelo only reads calendars, every 15 minutes. The link is kept on Lelo’s server and isn’t shown again; anyone with it can see the calendar, so treat it like a password.</p>
        </div>
      </section>

      <section className="section" aria-labelledby="con-mail">
        <h2 className="h2" id="con-mail">
          Mail
        </h2>
        <p className="cap section-note">Suggestions from Outlook and Gmail come later. They need a sign-in with Microsoft and Google that Lelo doesn’t have yet.</p>
      </section>
    </div>
  );
}
