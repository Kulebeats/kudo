import { useSyncExternalStore } from 'react';

// Keep in step with web/public/theme.js, which applies the same choice before the first paint.
export type ThemePref = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';
export type Contrast = 'normal' | 'high';

const THEME_KEY = 'kudo.theme';
const CONTRAST_KEY = 'kudo.contrast';
const BACKGROUND: Record<Theme, string> = { light: '#FFFFFF', dark: '#111317' };

const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing can refuse storage. The choice then lasts until the page closes.
  }
}

let pref: ThemePref = ((v) => (v === 'light' || v === 'dark' ? v : 'system'))(read(THEME_KEY));
let contrast: Contrast = read(CONTRAST_KEY) === 'high' ? 'high' : 'normal';

export function resolveTheme(p: ThemePref, systemDark: boolean): Theme {
  if (p === 'system') return systemDark ? 'dark' : 'light';
  return p;
}

function apply(): void {
  const theme = resolveTheme(pref, media.matches);
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.contrast = contrast;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BACKGROUND[theme]);
  listeners.forEach((l) => l());
}

media.addEventListener('change', apply);
// Another KuDo window changed the setting.
window.addEventListener('storage', (e) => {
  if (e.key !== THEME_KEY && e.key !== CONTRAST_KEY) return;
  const t = read(THEME_KEY);
  pref = t === 'light' || t === 'dark' ? t : 'system';
  contrast = read(CONTRAST_KEY) === 'high' ? 'high' : 'normal';
  apply();
});

export function setThemePref(next: ThemePref): void {
  pref = next;
  write(THEME_KEY, next);
  apply();
}

export function setContrast(next: Contrast): void {
  contrast = next;
  write(CONTRAST_KEY, next);
  apply();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const snapshot = useSyncExternalStore(subscribe, () => `${pref}|${contrast}|${media.matches ? 'd' : 'l'}`);
  const [p, c] = snapshot.split('|') as [ThemePref, Contrast];
  return { pref: p, contrast: c, theme: resolveTheme(p, media.matches) };
}
