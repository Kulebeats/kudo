import { matchRoute } from './lib/routes';
import { usePath } from './lib/router';
import { useSession } from './lib/session';
import { useIsPhone } from './lib/useIsPhone';
import { pageFor } from './screens/pages';
import { SignIn, Unreachable } from './screens/SignIn';
import { PcShell } from './shell/PcShell';
import { PhoneShell } from './shell/PhoneShell';

export function App() {
  const { session, signIn, signOut, retry } = useSession();
  const path = usePath();
  const isPhone = useIsPhone();

  // Nothing is drawn while the first check runs: it takes a moment, and a spinner would only flash.
  if (session.state === 'loading') return null;
  if (session.state === 'unreachable') return <Unreachable onRetry={retry} />;
  if (session.state === 'signedOut') return <SignIn onSignIn={signIn} />;

  const route = matchRoute(path);
  const page = pageFor(route, { signOut });

  return (
    <>
      <title>{route.screen === 'plan' ? 'KuDo' : `${page.title} · KuDo`}</title>
      {isPhone ? <PhoneShell page={page} path={path} /> : <PcShell page={page} path={path} showAdd={route.screen === 'plan'} />}
    </>
  );
}
