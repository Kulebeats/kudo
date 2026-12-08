import { useEffect } from 'react';
import { TaskDetailsHost } from './components/TaskDetails';
import { ToastHost } from './components/Toast';
import { useKinds, useLists, useTasks } from './data/hooks';
import { clearDevice, startSync } from './data/store';
import { matchRoute } from './lib/routes';
import { usePath, useQueryParam } from './lib/router';
import { registerExistingPush } from './lib/push';
import { useSession } from './lib/session';
import { useToday } from './lib/today';
import { useIsPhone } from './lib/useIsPhone';
import { pageFor } from './screens/pages';
import { SignIn, Unreachable } from './screens/SignIn';
import { PcShell } from './shell/PcShell';
import { PhoneShell } from './shell/PhoneShell';

export function App() {
  const { session, signIn, signOut, expired, retry } = useSession();

  // Nothing is drawn while the first check runs: it takes a moment, and a spinner would only flash.
  if (session.state === 'loading') return null;
  if (session.state === 'unreachable') return <Unreachable onRetry={retry} />;
  if (session.state === 'signedOut') return <SignIn onSignIn={signIn} />;
  return (
    <SignedIn
      signOut={async () => {
        await signOut();
        await clearDevice();
      }}
      expired={expired}
    />
  );
}

function SignedIn({ signOut, expired }: { signOut: () => Promise<void>; expired: () => void }) {
  const path = usePath();
  const taskId = useQueryParam('task');
  const isPhone = useIsPhone();
  const today = useToday();
  const kinds = useKinds();
  const lists = useLists();
  const tasks = useTasks();

  useEffect(() => startSync(expired), [expired]);
  useEffect(registerExistingPush, []);

  // The device database opens in a moment; the shell waits for it rather than flashing empty screens.
  if (!kinds || !lists || !tasks) return null;

  const route = matchRoute(path);
  const page = pageFor(route, { tasks, kinds, lists, today, signOut });
  const shared = { page, path, kinds, lists, today };

  return (
    <>
      <title>{route.screen === 'plan' ? 'KuDo' : `${page.title} · KuDo`}</title>
      {isPhone ? <PhoneShell {...shared} /> : <PcShell {...shared} tasks={tasks} />}
      <TaskDetailsHost id={taskId} kinds={kinds} lists={lists} today={today} />
      <ToastHost aboveBar={isPhone} />
    </>
  );
}
