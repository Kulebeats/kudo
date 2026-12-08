import { useSyncExternalStore, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
window.addEventListener('popstate', () => listeners.forEach((l) => l()));

function here(): string {
  return window.location.pathname + window.location.search;
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (to === here()) return;
  if (options.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/** One value from the address's query, such as the task whose details are open. */
export function useQueryParam(name: string): string | null {
  return useSyncExternalStore(subscribe, () => new URLSearchParams(window.location.search).get(name));
}

/** Opens a task's details over the current screen. The phone's Back button closes them. */
export function openTask(id: string): void {
  const params = new URLSearchParams(window.location.search);
  const replace = params.has('task');
  params.set('task', id);
  navigate(`${window.location.pathname}?${params}`, { replace });
}

export function closeTask(): void {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('task')) return;
  params.delete('task');
  const rest = params.toString();
  navigate(window.location.pathname + (rest ? `?${rest}` : ''), { replace: true });
}

/** Props for an in-app link: a real href, so opening in a new tab works, with a click that does not reload. */
export function linkProps(path: string) {
  return {
    href: path,
    onClick(e: MouseEvent<HTMLAnchorElement>) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(path);
    },
  };
}
