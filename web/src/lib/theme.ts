import { useSyncExternalStore } from 'react';

// Keep in step with web/public/theme.js, which applies the same choice before the first paint.
export type ThemePref = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';
export type Contrast = 'normal' | 'high';
/** The light theme's background: white, or a light grey with white surfaces. */
export type LightStyle = 'white' | 'grey';
/** Comfortable keeps the touch-sized rows; compact fits more on screen. */
export type Density = 'comfortable' | 'compact';

const THEME_KEY = 'kudo.theme';
const CONTRAST_KEY = 'kudo.contrast';
const LIGHT_KEY = 'kudo.light';
const DENSITY_KEY = 'kudo.density';
const KEYS = [THEME_KEY, CONTRAST_KEY, LIGHT_KEY, DENSITY_KEY];
// The browser bar matches the page background. Keep in step with tokens.css and theme.js.
const BACKGROUND = { white: '#FFFFFF', grey: '#F1F2F4', dark: '#1C1F24' };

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

let pref: ThemePref = 'system';
let contrast: Contrast = 'normal';
let light: LightStyle = 'white';
let density: Density = 'comfortable';

function load(): void {
  const t = read(THEME_KEY);
  pref = t === 'light' || t === 'dark' ? t : 'system';
  contrast = read(CONTRAST_KEY) === 'high' ? 'high' : 'normal';
  light = read(LIGHT_KEY) === 'grey' ? 'grey' : 'white';
  density = read(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable';
}
load();

export function resolveTheme(p: ThemePref, systemDark: boolean): Theme {
  if (p === 'system') return systemDark ? 'dark' : 'light';
  return p;
}

function apply(): void {
  const theme = resolveTheme(pref, media.matches);
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.contrast = contrast;
  root.dataset.light = light;
  root.dataset.density = density;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? BACKGROUND.dark : BACKGROUND[light]);
  listeners.forEach((l) => l());
}

media.addEventListener('change', apply);
// Another Lelo window changed the setting.
window.addEventListener('storage', (e) => {
  if (!e.key || !KEYS.includes(e.key)) return;
  load();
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

export function setLightStyle(next: LightStyle): void {
  light = next;
  write(LIGHT_KEY, next);
  apply();
}

export function setDensity(next: Density): void {
  density = next;
  write(DENSITY_KEY, next);
  apply();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const snapshot = useSyncExternalStore(subscribe, () => `${pref}|${contrast}|${light}|${density}|${media.matches ? 'd' : 'l'}`);
  const [p, c, l, d] = snapshot.split('|') as [ThemePref, Contrast, LightStyle, Density];
  return { pref: p, contrast: c, light: l, density: d, theme: resolveTheme(p, media.matches) };
}
