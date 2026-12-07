import { useSyncExternalStore } from 'react';

// One toast at a time at the bottom of the screen, usually with Undo. Every change in KuDo offers one.

export interface Toast {
  id: number;
  text: string;
  /** Runs when Undo is pressed. */
  undo?: () => Promise<unknown> | void;
  /** Extra one-tap choices, such as picking a kind for a task just added. */
  choices?: { label: string; token?: string; run: () => Promise<unknown> | void }[];
}

let current: Toast | null = null;
let next = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function showToast(toast: Omit<Toast, 'id'>, ms = toast.choices ? 10_000 : 6000): void {
  current = { ...toast, id: next++ };
  clearTimeout(timer);
  timer = setTimeout(dismissToast, ms);
  emit();
}

export function dismissToast(): void {
  clearTimeout(timer);
  current = null;
  emit();
}

export function useToast(): Toast | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
