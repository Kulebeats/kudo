import { useEffect, useState, type FormEvent } from 'react';
import { CLAUDE_LABEL, type AccessKeysResponse, type NewAccessKey } from '@kudo/shared';
import { Button } from '../components';
import { api } from '../lib/api';

const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the text is on screen to select by hand.
    }
  }
  return (
    <div className="claude-copy">
      <span className="cap">{label}</span>
      <code className="mail-code claude-value">{value}</code>
      <button type="button" className="link" onClick={() => void copy()} aria-live="polite">
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** Access keys that let Claude read the plan and add, change and finish tasks. */
export function ClaudeConnection() {
  const [state, setState] = useState<AccessKeysResponse | null>(null);
  const [fresh, setFresh] = useState<string>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    api.accessKeys().then(
      (s) => live && setState(s),
      (err: unknown) => live && setError(err instanceof Error ? err.message : 'Access keys could not be loaded.'),
    );
    return () => {
      live = false;
    };
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const made: NewAccessKey = await api.addAccessKey(name);
      setState({ keys: made.keys, url: made.url });
      setFresh(made.key);
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The key could not be made.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError(undefined);
    try {
      setState(await api.removeAccessKey(id));
      setFresh(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The key could not be removed.');
    }
  }

  return (
    <section className="section" aria-labelledby="con-claude">
      <h2 className="h2" id="con-claude">
        Claude
      </h2>
      <div className="rows">
        {state?.keys.map((k) => (
          <div className="row cal-row" key={k.id}>
            <span className="grow">
              {k.name}
              <span className="cap row-note">
                Made {date(k.createdAt)}, {k.lastUsedAt ? `last used ${date(k.lastUsedAt)}` : 'not used yet'}
              </span>
            </span>
            <button type="button" className="link" onClick={() => void remove(k.id)} aria-label={`Remove the key ${k.name}`}>
              Remove
            </button>
          </div>
        ))}
        {state && state.keys.length === 0 && (
          <div className="row">
            <span className="grow cap">No access key yet. Make one below, then add Lelo to Claude as a connector.</span>
          </div>
        )}
      </div>

      {fresh && state && (
        <div className="claude-fresh" role="status">
          <p className="cap">
            <b>Copy the key now.</b> It isn’t shown again. Paste it into Claude’s connector settings, not into a chat.
          </p>
          <CopyRow label="Address" value={state.url} />
          <CopyRow label="Key" value={fresh} />
        </div>
      )}

      <form className="cal-add" onSubmit={(e) => void create(e)}>
        <h3 className="cal-add-head">Make an access key</h3>
        <label htmlFor="claude-key-name">Name (optional)</label>
        <input id="claude-key-name" type="text" maxLength={60} placeholder="Claude, Claude Code on the PC…" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <div>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Making the key…' : 'Make a key'}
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
          <b>In Claude:</b> open Customize, then Connectors, and add a custom connector. Give it the address{state ? <> {state.url}</> : ''}, choose API key as the sign-in, and paste the
          key as a Bearer token. Set the tools that change tasks to ask first.
        </p>
        <p>
          <b>In Claude Code:</b> run <code className="mail-code">claude mcp add --transport http lelo {state?.url ?? 'the address'} --header "Authorization: Bearer YOUR-KEY"</code>
        </p>
        <p>
          With a key, Claude can read the plan and add, change, finish and reopen tasks. It can’t delete anything, sign in, or reach calendars, mail or this page. Tasks it adds carry
          the label @{CLAUDE_LABEL}. Removing a key stops it at once, and changing the password removes every key.
        </p>
      </div>
    </section>
  );
}
