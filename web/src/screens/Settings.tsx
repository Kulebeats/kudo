import { useEffect, useState } from 'react';
import { Button, Segmented, Switch } from '../components';
import { api } from '../lib/api';
import { useInstall } from '../lib/install';
import { linkProps } from '../lib/router';
import { setContrast, setThemePref, useTheme, type ThemePref } from '../lib/theme';
import { useIsPhone } from '../lib/useIsPhone';

const THEMES: readonly { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function Settings({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const { pref, contrast } = useTheme();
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
