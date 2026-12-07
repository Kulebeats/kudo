import { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let saved: InstallPromptEvent | undefined;
const listeners = new Set<() => void>();

// Chrome and Edge fire this once the page can be installed. It can arrive before React starts.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  saved = e as InstallPromptEvent;
  listeners.forEach((l) => l());
});
window.addEventListener('appinstalled', () => {
  saved = undefined;
  listeners.forEach((l) => l());
});

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isApple(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export type InstallState = 'installed' | 'ready' | 'apple' | 'manual';

export function useInstall() {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);

  const state: InstallState = isStandalone() ? 'installed' : saved ? 'ready' : isApple() ? 'apple' : 'manual';

  async function install(): Promise<void> {
    if (!saved) return;
    const event = saved;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') saved = undefined;
    bump((n) => n + 1);
  }

  return { state, install };
}
