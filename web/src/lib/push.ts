import { useCallback, useEffect, useState } from 'react';
import { setPrefs } from '../data/actions';
import { api, OfflineError } from './api';

/**
 * Notifications on this device: whether the browser can do them, whether they are on here, and
 * turning them on or off. The device's subscription is kept by the browser; the server keeps a copy
 * so it can send to it.
 */
export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on' | 'working';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** On an iPhone, a web app can show notifications only once it is on the home screen. */
const needsInstall = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The service worker, or null if none starts within a few seconds (a plain http address, say). */
async function worker(): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((done) => setTimeout(() => done(null), 5000))]);
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await worker();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** What can be told without asking the browser for the subscription. */
function quickState(): PushState {
  if (!supported()) return needsInstall() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return 'working';
}

/**
 * Whether this device gets notifications. A browser subscription alone isn't enough: the server must
 * have it too (it drops it when the session that added it signs out), so it is handed over again here.
 */
async function check(): Promise<PushState> {
  const quick = quickState();
  if (quick !== 'working') return quick;
  const sub = await currentSubscription();
  if (!sub || Notification.permission !== 'granted') return 'off';
  try {
    await api.addPushDevice(sub.toJSON());
    return 'on';
  } catch (err) {
    // With no connection, trust the browser; the server copy is checked again next time.
    return err instanceof OfflineError ? 'on' : 'off';
  }
}

/** Run at start: makes sure the server still has this device's subscription. */
export function registerExistingPush(): void {
  if (quickState() === 'working') void check().catch(() => undefined);
}

/** On sign-out: this device stops getting notifications. */
export async function forgetPushHere(): Promise<void> {
  if (quickState() !== 'working') return;
  const sub = await currentSubscription();
  await sub?.unsubscribe();
}

export function usePush() {
  const [state, setState] = useState<PushState>(quickState);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();

  const refresh = useCallback(async () => {
    setState(await check());
  }, []);

  useEffect(() => {
    if (quickState() !== 'working') return;
    let live = true;
    void check().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);

  const turnOn = async () => {
    setError(undefined);
    setState('working');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setState(permission === 'denied' ? 'blocked' : 'off');
      const reg = await worker();
      if (!reg) throw new Error('Lelo’s background worker isn’t running. Reload the page and try again.');
      const { publicKey } = await api.pushKey();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        // The browser signs up with its push service (Google's, on Android). Don't wait for ever if that can't be reached.
        sub = await Promise.race([
          reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }),
          new Promise<never>((_, fail) => setTimeout(() => fail(new Error('The notification service didn’t answer. Check the connection and try again.')), 20_000)),
        ]);
      }
      await api.addPushDevice(sub.toJSON());
      // Reminders are reckoned in this device's time zone.
      await setPrefs({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setState('on');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Notifications could not be turned on.');
      await refresh();
    }
  };

  const turnOff = async () => {
    setError(undefined);
    setState('working');
    try {
      const sub = await currentSubscription();
      if (sub) {
        await api.removePushDevice(sub.endpoint).catch(() => undefined);
        await sub.unsubscribe();
      }
    } finally {
      await refresh();
    }
  };

  const test = async () => {
    setError(undefined);
    setNote('Sending…');
    const sub = await currentSubscription();
    if (!sub) {
      setNote(undefined);
      setError('This browser has no notification sign-up any more. Turn notifications on again.');
      return refresh();
    }
    try {
      await api.testPush(sub.endpoint);
      setNote('Sent. It should appear within a few seconds. If it doesn’t, check that notifications for Lelo are allowed in the phone’s settings and that Do Not Disturb is off.');
    } catch (err) {
      setNote(undefined);
      setError(err instanceof Error ? err.message : 'The test could not be sent.');
    }
  };

  /** Shows one without the server or Google, to tell the phone's own settings apart from delivery. */
  const local = async () => {
    setError(undefined);
    try {
      const reg = await worker();
      if (!reg) throw new Error('Lelo’s background worker isn’t running. Reload the page and try again.');
      await reg.showNotification('Lelo, shown by this device', {
        body: 'If you see this, the device shows Lelo’s notifications, and a missing test came from delivery.',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        tag: 'local-test',
      });
      setNote('Shown by this device. If nothing appeared, notifications for Lelo are off in the device’s settings.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The device wouldn’t show a notification.');
    }
  };

  return { state, error, note, turnOn, turnOff, test, local };
}
