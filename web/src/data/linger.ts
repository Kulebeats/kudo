import { useSyncExternalStore } from 'react';

// A ticked row stays in place, struck through, for about a second. Then it slides out and the gap closes.

type Phase = 'done' | 'leaving';
let phases = new Map<string, Phase>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const LINGER_MS = 900;
export const LEAVE_MS = 260;

export function linger(id: string): void {
  phases = new Map(phases).set(id, 'done');
  emit();
  setTimeout(() => {
    if (!phases.has(id)) return;
    phases = new Map(phases).set(id, 'leaving');
    emit();
  }, LINGER_MS);
  setTimeout(() => {
    phases = new Map(phases);
    phases.delete(id);
    emit();
  }, LINGER_MS + LEAVE_MS);
}

export function unlinger(id: string): void {
  if (!phases.has(id)) return;
  phases = new Map(phases);
  phases.delete(id);
  emit();
}

export function useLinger(): ReadonlyMap<string, Phase> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => phases,
  );
}
