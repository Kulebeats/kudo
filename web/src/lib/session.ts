import { useCallback, useEffect, useState } from 'react';
import type { Me } from '@kudo/shared';
import { forgetPushHere } from './push';
import { api, HttpError } from './api';

export type Session =
  | { state: 'loading' }
  | { state: 'signedOut' }
  | { state: 'signedIn'; me: Me }
  | { state: 'unreachable' };

async function check(): Promise<Session> {
  try {
    return { state: 'signedIn', me: await api.me() };
  } catch (err) {
    return err instanceof HttpError && err.status === 401 ? { state: 'signedOut' } : { state: 'unreachable' };
  }
}

export function useSession() {
  const [session, setSession] = useState<Session>({ state: 'loading' });

  useEffect(() => {
    let live = true;
    void check().then((s) => live && setSession(s));
    return () => {
      live = false;
    };
  }, []);

  const signIn = useCallback(async (password: string) => {
    setSession({ state: 'signedIn', me: await api.login(password) });
  }, []);

  const signOut = useCallback(async () => {
    // The server forgets this device's notifications with the session; the browser forgets them too.
    await forgetPushHere().catch(() => undefined);
    await api.logout();
    setSession({ state: 'signedOut' });
  }, []);

  const retry = useCallback(() => {
    setSession({ state: 'loading' });
    void check().then(setSession);
  }, []);

  /** The server said this device is no longer signed in (signed out elsewhere, or the password changed). */
  const expired = useCallback(() => setSession({ state: 'signedOut' }), []);

  return { session, signIn, signOut, expired, retry };
}
