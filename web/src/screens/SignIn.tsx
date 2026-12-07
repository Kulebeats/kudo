import { useState, type FormEvent } from 'react';
import { Button, PasswordField, Wordmark } from '../components';
import { HttpError } from '../lib/api';

export function SignIn({ onSignIn }: { onSignIn: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await onSignIn(password);
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'KuDo cannot reach its server. Check the connection and try again.');
      setBusy(false);
    }
  }

  return (
    <main className="gate">
      <div className="gate-box enter">
        <Wordmark size={24} />
        <h1 className="h1">Sign in</h1>
        <p className="muted">This device stays signed in until you sign out.</p>
        <form onSubmit={submit} noValidate>
          {/* Lets a password manager file the password under a name. */}
          <input className="sr-only" type="text" name="username" autoComplete="username" value="KuDo" readOnly tabIndex={-1} aria-hidden="true" />
          <PasswordField
            label="Password"
            name="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            error={error}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button variant="primary" type="submit" wide disabled={busy}>
            {busy ? 'Signing in' : 'Sign in'}
          </Button>
        </form>
      </div>
    </main>
  );
}

export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="gate">
      <div className="gate-box enter">
        <Wordmark size={24} />
        <h1 className="h1">No connection</h1>
        <p className="muted">KuDo cannot reach its server. Working without a connection arrives in version 0.4.</p>
        <Button variant="primary" wide onClick={onRetry}>
          Try again
        </Button>
      </div>
    </main>
  );
}
