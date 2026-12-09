import { useEffect, useState } from 'react';
import type { MailItem } from '@kudo/shared';
import { api } from '../lib/api';

/**
 * Messages the server's mail rules picked out. The last answer is kept on the device, so
 * suggestions still show with no connection; the server is asked again every 15 minutes.
 */
const KEY = 'kudo.mail';
const CHANGED = 'kudo:mail-changed';
const EVERY_MS = 15 * 60_000;

function readSaved(): MailItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as MailItem[]) : [];
  } catch {
    return [];
  }
}

/** Tell every screen that reads mail to ask again (after signing in, switching or removing an account). */
export function mailChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

export function useMailItems(): MailItem[] {
  const [items, setItems] = useState<MailItem[]>(readSaved);

  useEffect(() => {
    let live = true;
    const load = () =>
      api.mailItems().then(
        (r) => {
          if (!live) return;
          setItems(r.items);
          try {
            localStorage.setItem(KEY, JSON.stringify(r.items));
          } catch {
            /* full storage: shown until the page closes */
          }
        },
        () => undefined,
      );
    void load();
    const timer = setInterval(load, EVERY_MS);
    window.addEventListener(CHANGED, load);
    window.addEventListener('online', load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener(CHANGED, load);
      window.removeEventListener('online', load);
    };
  }, []);

  return items;
}
