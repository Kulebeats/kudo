import { useEffect } from 'react';
import { navigate } from './router';

/** True while the person is typing, so single-key shortcuts stay out of the way. */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/**
 * PC keyboard: Ctrl+K (or Cmd+K) and "/" search; "n" goes to the add box; "g" then "p", "b" or "i"
 * opens the plan, backlog or Insights.
 */
export function useShortcuts(): void {
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/search');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key === '/') {
        e.preventDefault();
        navigate('/search');
      } else if (e.key === 'n') {
        const box = document.querySelector<HTMLTextAreaElement>('.qa textarea');
        if (box) {
          e.preventDefault();
          box.focus();
        }
      } else if (e.key === 'g') {
        pendingG = Date.now();
      } else if (Date.now() - pendingG < 1000) {
        const to = { p: '/', b: '/backlog', i: '/insights', s: '/settings' }[e.key];
        pendingG = 0;
        if (to) {
          e.preventDefault();
          navigate(to);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
