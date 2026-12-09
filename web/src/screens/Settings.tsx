import { useEffect, useState } from 'react';
import { Button, Kbd, Segmented, Switch } from '../components';
import { api } from '../lib/api';
import { useInstall } from '../lib/install';
import { linkProps } from '../lib/router';
import { setContrast, setDensity, setLightStyle, setThemePref, useTheme, type Density, type LightStyle, type ThemePref } from '../lib/theme';
import { useIsPhone } from '../lib/useIsPhone';
import { setPlanStart, setPlanLength, setPrefs } from '../data/actions';
import { usePlan, usePrefs } from '../data/hooks';
import { usePush, type PushState } from '../lib/push';
import { useToday } from '../lib/today';
import { DEADLINE_WARNING_AT, PACKING_LIST, PLAN_LENGTHS, isHm, packingItems, planEnd, dayInText } from '@kudo/shared';

const THEMES: readonly { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];
const LIGHTS: readonly { value: LightStyle; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'grey', label: 'Light grey' },
];
const DENSITIES: readonly { value: Density; label: string }[] = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
];

const DAILY_GOALS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15];

export function Settings({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const { pref, contrast, light, density } = useTheme();
  const today = useToday();
  const plan = usePlan(today);
  const prefs = usePrefs();
  const { state, install } = useInstall();
  const isPhone = useIsPhone();
  const [serverVersion, setServerVersion] = useState<string>();
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let live = true;
    api.health().then(
      (h) => live && setServerVersion(h.version),
      () => live && setServerVersion('not reachable'),
    );
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="narrow">
      <section className="section" aria-labelledby="set-look" style={{ marginTop: 0 }}>
        <h2 className="h2" id="set-look">
          Look
        </h2>
        <div className="rows">
          <div className="row">
            <span className="grow">Theme</span>
            <Segmented label="Theme" value={pref} options={THEMES} onChange={setThemePref} />
          </div>
          <div className="row">
            <span className="grow">
              Light background
              <span className="cap row-note">Used whenever the light theme is on.</span>
            </span>
            <Segmented label="Light background" value={light} options={LIGHTS} onChange={setLightStyle} />
          </div>
          <div className="row">
            <span className="grow">
              Density
              <span className="cap row-note">Compact fits more tasks on the screen. Set on each device.</span>
            </span>
            <Segmented label="Density" value={density} options={DENSITIES} onChange={setDensity} />
          </div>
          <div className="row">
            <span className="grow">Higher contrast</span>
            <Switch label="Higher contrast" checked={contrast === 'high'} onChange={(on) => setContrast(on ? 'high' : 'normal')} />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="set-plan">
        <h2 className="h2" id="set-plan">
          Plan
        </h2>
        <div className="rows">
          <div className="row">
            <span className="grow">Length</span>
            <Segmented
              label="Plan length"
              value={String(plan.length)}
              options={PLAN_LENGTHS.map((n) => ({ value: String(n), label: `${n} days` }))}
              onChange={(v) => void setPlanLength(plan, Number(v))}
            />
          </div>
          <div className="row">
            <label className="grow" htmlFor="plan-start">
              Started
              <span className="cap" style={{ marginLeft: 8 }}>
                runs to {dayInText(planEnd(plan), today)}
              </span>
            </label>
            <input id="plan-start" type="date" value={plan.start} onChange={(e) => e.target.value && void setPlanStart(plan, e.target.value)} />
          </div>
          <div className="row">
            <label className="grow" htmlFor="daily-goal">
              Daily goal
              <span className="cap" style={{ marginLeft: 8 }}>
                shown quietly beside the plan’s progress
              </span>
            </label>
            <select id="daily-goal" value={prefs.dailyGoal} onChange={(e) => void setPrefs({ dailyGoal: Number(e.target.value) })}>
              <option value={0}>Off</option>
              {DAILY_GOALS.map((n) => (
                <option key={n} value={n}>
                  {n} tasks a day
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <span className="grow">Kinds, lists and views</span>
            <a className="link" {...linkProps('/lists')}>
              Edit
            </a>
          </div>
        </div>
      </section>

      <Reminders />
      <Trips />

      {!isPhone && (
        <section className="section" aria-labelledby="set-keys">
          <h2 className="h2" id="set-keys">
            Keyboard
          </h2>
          <div className="rows keys">
            <div className="row">
              <span className="grow">Search</span>
              <Kbd>Ctrl K</Kbd> <Kbd>/</Kbd>
            </div>
            <div className="row">
              <span className="grow">Add a task</span>
              <Kbd>N</Kbd>
            </div>
            <div className="row">
              <span className="grow">Focus on today’s tasks, on the plan</span>
              <Kbd>F</Kbd>
            </div>
            <div className="row">
              <span className="grow">Go to the plan, backlog, Insights or Settings</span>
              <Kbd>G</Kbd> then <Kbd>P</Kbd> <Kbd>B</Kbd> <Kbd>I</Kbd> <Kbd>S</Kbd>
            </div>
            <div className="row">
              <span className="grow">Close details or the add box</span>
              <Kbd>Esc</Kbd>
            </div>
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="set-device">
        <h2 className="h2" id="set-device">
          This device
        </h2>
        <div className="rows">
          <div className="row">
            <span className="grow">Install Lelo</span>
            {state === 'ready' && <Button onClick={() => void install()}>Install</Button>}
            {state === 'installed' && <span className="value">Installed</span>}
          </div>
        </div>
        {state === 'apple' && (
          <p className="cap section-note">In Safari, tap Share, then “Add to Home Screen”. Lelo then opens like any other app.</p>
        )}
        {state === 'manual' && (
          <p className="cap section-note">
            Open the browser menu and choose “Install Lelo” or “Add to Home screen”. Installing needs a secure (https) address.
          </p>
        )}
      </section>

      {isPhone && (
        <section className="section" aria-labelledby="set-more">
          <h2 className="h2" id="set-more">
            More
          </h2>
          <div className="rows">
            <a className="row" {...linkProps('/suggested')}>
              <span className="grow">Suggested</span>
            </a>
            <a className="row" {...linkProps('/connections')}>
              <span className="grow">Connections</span>
            </a>
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="set-account">
        <h2 className="h2" id="set-account">
          Account
        </h2>
        <div className="rows">
          <div className="row">
            <span className="grow">Signed in on this device</span>
            <Button
              disabled={signingOut}
              onClick={() => {
                setSigningOut(true);
                onSignOut().catch(() => setSigningOut(false));
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="set-about">
        <h2 className="h2" id="set-about">
          About
        </h2>
        <div className="rows">
          <div className="row">
            <span className="grow">App version</span>
            <span className="value num">{__APP_VERSION__}</span>
          </div>
          <div className="row">
            <span className="grow">Server version</span>
            <span className="value num">{serverVersion ?? ''}</span>
          </div>
          <a className="row" {...linkProps('/components')}>
            <span className="grow">Component sheet</span>
          </a>
        </div>
      </section>
    </div>
  );
}

const DEVICE_NOTE: Partial<Record<PushState, string>> = {
  blocked: 'Notifications are blocked for Lelo in this browser. Allow them in the site settings (the icon beside the address), then come back here.',
  unsupported: 'This browser can’t show notifications. Chrome, Edge and Firefox can.',
  'needs-install': 'On an iPhone, add Lelo to the home screen first (Share, then “Add to Home Screen”), then open it from there.',
};

/** Which reminders are sent, and whether this device gets them. */
function Reminders() {
  const prefs = usePrefs();
  const push = usePush();
  const time = (field: 'morningAt' | 'eveningAt', label: string) => (
    <input
      type="time"
      aria-label={label}
      value={prefs[field]}
      onChange={(e) => isHm(e.target.value) && void setPrefs({ [field]: e.target.value })}
    />
  );
  return (
    <section className="section" aria-labelledby="set-reminders">
      <h2 className="h2" id="set-reminders">
        Reminders
      </h2>
      <div className="rows">
        <div className="row">
          <span className="grow">On this device</span>
          {push.state === 'on' && (
            <>
              <Button onClick={() => void push.test()}>Send a test</Button>
              <Button onClick={() => void push.turnOff()}>Turn off</Button>
            </>
          )}
          {push.state === 'off' && (
            <Button variant="primary" onClick={() => void push.turnOn()}>
              Turn on
            </Button>
          )}
          {push.state === 'working' && <span className="value">Checking…</span>}
          {push.state === 'blocked' && <span className="value">Blocked</span>}
          {(push.state === 'unsupported' || push.state === 'needs-install') && <span className="value">Not available</span>}
        </div>
        <div className="row">
          <span className="grow">
            Task reminders
            <span className="cap row-note">For tasks with a reminder set in their details</span>
          </span>
          <Switch label="Task reminders" checked={prefs.taskAlerts} onChange={(on) => void setPrefs({ taskAlerts: on })} />
        </div>
        <div className="row">
          <span className="grow">
            Morning summary
            <span className="cap row-note">What’s on today, what’s late, and where the plan stands</span>
          </span>
          {prefs.morning && time('morningAt', 'Morning summary time')}
          <Switch label="Morning summary" checked={prefs.morning} onChange={(on) => void setPrefs({ morning: on })} />
        </div>
        <div className="row">
          <span className="grow">
            Evening nudge
            <span className="cap row-note">A look at tomorrow</span>
          </span>
          {prefs.evening && time('eveningAt', 'Evening nudge time')}
          <Switch label="Evening nudge" checked={prefs.evening} onChange={(on) => void setPrefs({ evening: on })} />
        </div>
        <div className="row">
          <span className="grow">
            Deadline warnings
            <span className="cap row-note">The day before a deadline, at {DEADLINE_WARNING_AT}</span>
          </span>
          <Switch label="Deadline warnings" checked={prefs.deadlines} onChange={(on) => void setPrefs({ deadlines: on })} />
        </div>
      </div>
      {DEVICE_NOTE[push.state] && <p className="cap section-note">{DEVICE_NOTE[push.state]}</p>}
      {push.state === 'on' && (
        <p className="cap section-note">
          Test not showing?{' '}
          <button type="button" className="link" onClick={() => void push.local()}>
            Show one from this device
          </button>{' '}
          to check the device’s own settings.
        </p>
      )}
      {push.note && !push.error && (
        <p className="cap section-note" aria-live="polite">
          {push.note}
        </p>
      )}
      {push.error && (
        <p className="cap section-note error" role="alert">
          {push.error}
        </p>
      )}
      <p className="cap section-note">
        Reminders go to every device where they are turned on. Times are in {prefs.timeZone.replace(/_/g, ' ')} time.
      </p>
    </section>
  );
}

/** The packing list a trip's packing task starts with. Saved when the box loses focus. */
function Trips() {
  const prefs = usePrefs();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? prefs.packingList;
  const save = (value: string) => {
    setDraft(null);
    const next = value.slice(0, 2000);
    if (next !== prefs.packingList) void setPrefs({ packingList: next });
  };
  const items = packingItems(text).length;
  return (
    <section className="section" aria-labelledby="set-trips">
      <h2 className="h2" id="set-trips">
        Trips
      </h2>
      <label className="field-label" htmlFor="packing-list">
        Packing list <span className="cap num">{items} {items === 1 ? 'item' : 'items'}</span>
      </label>
      <textarea
        id="packing-list"
        className="packing"
        rows={9}
        maxLength={2000}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => save(e.target.value)}
      />
      <p className="cap section-note">
        One item per line. When a trip is on a connected calendar, Lelo offers a packing task due the day before, with these items as its steps.{' '}
        {prefs.packingList !== PACKING_LIST && (
          <button type="button" className="link" onClick={() => save(PACKING_LIST)}>
            Use the starter list
          </button>
        )}
      </p>
    </section>
  );
}
