import { useEffect, useState, type FormEvent } from 'react';
import { MAIL_PROVIDER_NAME, MAIL_PROVIDERS, type MailAppInfo, type MailProvider, type MailStatus, type MicrosoftAudience } from '@kudo/shared';
import { Button, LinkButton, Switch } from '../components';
import { mailChanged } from '../data/mail';
import { api } from '../lib/api';
import { navigate } from '../lib/router';

function ago(ms: number | null): string {
  if (ms === null) return 'not read yet';
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return 'read just now';
  if (min < 60) return `read ${min} min ago`;
  return `read ${Math.round(min / 60)} h ago`;
}

const COMPANY: Record<MailProvider, string> = { microsoft: 'Microsoft', google: 'Google' };

/** The steps to make the app registration (Microsoft) or OAuth client (Google) that sign-in needs. */
function Steps({ app }: { app: MailAppInfo }) {
  const redirect = <code className="mail-code">{app.redirectUri}</code>;
  if (app.provider === 'microsoft') {
    return (
      <ol className="mail-steps">
        <li>
          Sign in at entra.microsoft.com with your Outlook account. If it asks for a directory, sign up for a free Azure account first.
        </li>
        <li>App registrations, New registration: name it Lelo, choose “Personal Microsoft accounts only”, and add a Web redirect: {redirect}</li>
        <li>API permissions: add Microsoft Graph delegated permissions Mail.Read, offline_access and User.Read.</li>
        <li>Certificates &amp; secrets: add a client secret. Copy its Value, and the Application (client) ID from Overview, into the boxes here.</li>
      </ol>
    );
  }
  return (
    <ol className="mail-steps">
      <li>At console.cloud.google.com, create a project called Lelo and turn on the Gmail API.</li>
      <li>Google Auth Platform: fill in Branding, set Audience to External, add yourself as a test user, then Publish app (so the sign-in lasts longer than 7 days).</li>
      <li>Data access: add the scope gmail.readonly.</li>
      <li>Clients: create a Web application client with the redirect {redirect}, then copy its client ID and secret into the boxes here.</li>
    </ol>
  );
}

function AppForm({ app, onSaved }: { app: MailAppInfo; onSaved: (s: MailStatus) => void }) {
  const [clientId, setClientId] = useState(app.clientId ?? '');
  const [secret, setSecret] = useState('');
  const [audience, setAudience] = useState<MicrosoftAudience>(app.audience ?? 'personal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const id = `mail-${app.provider}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api.saveMailApp(app.provider, { clientId, clientSecret: secret, ...(app.provider === 'microsoft' ? { audience } : {}) }));
      setSecret('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The app details could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="cal-add mail-form" onSubmit={(e) => void save(e)}>
      <label htmlFor={`${id}-client`}>Client ID</label>
      {/* Not a sign-in: no password field and no names a password manager knows, so Chrome doesn't fill Lelo's own password in here. */}
      <input id={`${id}-client`} name={`${id}-client-id`} type="text" required autoComplete="off" data-1p-ignore data-lpignore="true" spellCheck={false} value={clientId} onChange={(e) => setClientId(e.target.value)} />
      <label htmlFor={`${id}-secret`}>Client secret{app.configured ? ' (leave empty to keep the saved one)' : ''}</label>
      <input
        id={`${id}-secret`}
        name={`${id}-app-secret`}
        type="text"
        className="masked"
        required={!app.configured}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        data-1p-ignore
        data-lpignore="true"
        spellCheck={false}
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
      />
      {app.provider === 'microsoft' && (
        <>
          <label htmlFor={`${id}-aud`}>Accounts the app is registered for</label>
          <select id={`${id}-aud`} value={audience} onChange={(e) => setAudience(e.target.value as MicrosoftAudience)}>
            <option value="personal">Personal Microsoft accounts only</option>
            <option value="work">Work or school accounts</option>
            <option value="both">Both</option>
          </select>
        </>
      )}
      <div>
        <Button type="submit" variant="primary" disabled={busy || !clientId.trim() || (!app.configured && !secret.trim())}>
          {busy ? 'Saving…' : 'Save app details'}
        </Button>
      </div>
      {error && (
        <p className="cap error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** Outlook and Gmail, for mail suggestions. Secrets and tokens stay on the server. */
export function MailConnections() {
  const [status, setStatus] = useState<MailStatus | null>(null);
  // Back from a sign-in, the address says how it went.
  const [back] = useState(() => new URLSearchParams(window.location.search));
  const [error, setError] = useState<string | undefined>(() => back.get('mailError') ?? undefined);
  const [notice, setNotice] = useState<string | undefined>(() => {
    const added = back.get('mailAdded');
    return added ? `Signed in as ${added}. Lelo reads its new mail every 15 minutes.` : undefined;
  });
  const [editing, setEditing] = useState<MailProvider | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    // Tidy the address once the result of a sign-in is on screen.
    const params = new URLSearchParams(window.location.search);
    if (params.has('mailAdded') || params.has('mailError')) {
      params.delete('mailAdded');
      params.delete('mailError');
      const rest = params.toString();
      navigate(window.location.pathname + (rest ? `?${rest}` : ''), { replace: true });
      mailChanged();
    }
    let live = true;
    api.mail().then(
      (s) => live && setStatus(s),
      (err: unknown) => live && setError(err instanceof Error ? err.message : 'Mail settings could not be loaded.'),
    );
    return () => {
      live = false;
    };
  }, [back]);

  const run = async (fn: () => Promise<MailStatus>, what: string) => {
    setError(undefined);
    setNotice(undefined);
    try {
      setStatus(await fn());
      mailChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : what);
    }
  };

  async function checkNow() {
    setChecking(true);
    await run(() => api.checkMail(), 'Mail could not be read.');
    setChecking(false);
  }

  return (
    <section className="section" aria-labelledby="con-mail">
      <h2 className="h2" id="con-mail">
        Mail
      </h2>
      {MAIL_PROVIDERS.map((p) => {
        const app = status?.apps.find((a) => a.provider === p);
        const accounts = status?.accounts.filter((a) => a.provider === p) ?? [];
        if (!app) return null;
        return (
          <div className="mail-provider" key={p}>
            <h3 className="cal-add-head">{MAIL_PROVIDER_NAME[p]}</h3>
            <div className="rows">
              {accounts.map((a) => (
                <div className="row cal-row" key={a.id}>
                  <span className="grow">
                    {a.email}
                    <span className={a.error ? 'cap row-note late' : 'cap row-note'}>{a.error ?? ago(a.checkedAt)}</span>
                  </span>
                  <Switch label={`Read ${a.email}`} checked={a.enabled} onChange={(on) => void run(() => api.updateMailAccount(a.id, on), 'The account could not be changed.')} />
                  <button type="button" className="link" aria-label={`Sign out of ${a.email}`} onClick={() => void run(() => api.removeMailAccount(a.id), 'The account could not be removed.')}>
                    Sign out
                  </button>
                </div>
              ))}
            </div>
            {app.configured && editing !== p ? (
              <p className="mail-actions">
                <a className="btn primary" href={`/api/mail/${p}/start`}>
                  {accounts.length ? `Sign in with another ${COMPANY[p]} account` : `Sign in with ${COMPANY[p]}`}
                </a>
                <LinkButton onClick={() => setEditing(p)}>Change app details</LinkButton>
              </p>
            ) : (
              <>
                <p className="cap section-note">
                  {MAIL_PROVIDER_NAME[p]} needs an app of your own at {COMPANY[p]} first. It takes about ten minutes, once:
                </p>
                <Steps app={app} />
                <AppForm
                  app={app}
                  onSaved={(s) => {
                    setStatus(s);
                    setEditing(null);
                  }}
                />
                {app.configured && (
                  <p className="mail-actions">
                    <LinkButton onClick={() => setEditing(null)}>Cancel</LinkButton>
                    <LinkButton onClick={() => void run(() => api.removeMailApp(p), 'The app could not be removed.').then(() => setEditing(null))}>
                      Remove the app and sign out
                    </LinkButton>
                  </p>
                )}
              </>
            )}
          </div>
        );
      })}
      {status?.accounts.length ? (
        <p className="mail-actions">
          <Button disabled={checking} onClick={() => void checkNow()}>
            {checking ? 'Reading mail…' : 'Read mail now'}
          </Button>
        </p>
      ) : null}
      {notice && (
        <p className="cap section-note" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="cap section-note error" role="alert">
          {error}
        </p>
      )}
      <p className="cap section-note">
        Lelo only reads mail, never sends or changes it. Every 15 minutes the server looks at the sender, subject and preview of new mail in the inbox, and keeps only messages that look like a bill, a delivery, a request from school or a travel booking, for two weeks. They show in Suggested, and nothing is added until you accept one.
      </p>
    </section>
  );
}
