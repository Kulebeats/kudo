import { useSyncExternalStore } from 'react';

// Tasks picked for one change together. Kept on this device only and cleared after each change.

let selected: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toggleSelected(id: string): void {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected = next;
  emit();
}

export function selectMany(ids: readonly string[]): void {
  selected = new Set([...selected, ...ids]);
  emit();
}

export function clearSelected(): void {
  if (selected.size === 0) return;
  selected = new Set();
  emit();
}

export function getSelected(): ReadonlySet<string> {
  return selected;
}

export function useSelected(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => selected,
  );
}
