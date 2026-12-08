import { useEffect, useState } from 'react';
import { Button, Kbd, Segmented, Switch } from '../components';
import { api } from '../lib/api';
import { useInstall } from '../lib/install';
import { linkProps } from '../lib/router';
import { setContrast, setThemePref, useTheme, type ThemePref } from '../lib/theme';
import { useIsPhone } from '../lib/useIsPhone';
import { setPlanStart, setPlanLength } from '../data/actions';
import { usePlan } from '../data/hooks';
import { useToday } from '../lib/today';
import { PLAN_LENGTHS, dayLabel, planEnd } from '@kudo/shared';

const THEMES: readonly { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function Settings({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const { pref, contrast } = useTheme();
  const today = useToday();
  const plan = usePlan(today);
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
                runs to {dayLabel(planEnd(plan), today).toLowerCase()}
              </span>
            </label>
            <input id="plan-start" type="date" value={plan.start} onChange={(e) => e.target.value && void setPlanStart(plan, e.target.value)} />
          </div>
          <div className="row">
            <span className="grow">Kinds and lists</span>
            <a className="link" {...linkProps('/lists')}>
              Edit
            </a>
          </div>
        </div>
      </section>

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
            <span className="grow">Install KuDo</span>
            {state === 'ready' && <Button onClick={() => void install()}>Install</Button>}
            {state === 'installed' && <span className="value">Installed</span>}
          </div>
        </div>
        {state === 'apple' && (
          <p className="cap section-note">In Safari, tap Share, then “Add to Home Screen”. KuDo then opens like any other app.</p>
        )}
        {state === 'manual' && (
          <p className="cap section-note">
            Open the browser menu and choose “Install KuDo” or “Add to Home screen”. Installing needs a secure (https) address.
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
