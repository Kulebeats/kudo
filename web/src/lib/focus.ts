import { useSyncExternalStore } from 'react';

/**
 * Focus mode on the PC: the sidebar and everything but today's tasks step aside. Kept per device.
 * "f" turns it on and off on the plan; Esc leaves it.
 */
const KEY = 'kudo.focus';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

let on = read();

export function setFocus(next: boolean): void {
  on = next;
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off');
  } catch {
    // Kept in memory only.
  }
  listeners.forEach((l) => l());
}

export function useFocus(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on,
  );
}
