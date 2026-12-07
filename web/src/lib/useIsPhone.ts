import { useSyncExternalStore } from 'react';

// Keep in step with the 760px breakpoint in styles/tokens.css.
const query = window.matchMedia('(max-width: 759.98px)');

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (l) => {
      query.addEventListener('change', l);
      return () => query.removeEventListener('change', l);
    },
    () => query.matches,
  );
}
