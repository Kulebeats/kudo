// Draws the app icons from one SVG and writes the PNG sizes an installable app needs.
// Run with `npm run icons` after changing the mark. The PNGs are committed.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const ACCENT = '#2563C9';
const out = new URL('../web/public/icons/', import.meta.url);

/** scale 1 fills the square (rounded by the page or the OS); a maskable icon keeps the mark inside the safe middle. */
function svg(size, { rounded, scale }) {
  const r = rounded ? size * 0.22 : 0;
  const k = (size / 64) * scale;
  const shift = (size - 64 * k) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${r}" fill="${ACCENT}"/>
  <g transform="translate(${shift} ${shift}) scale(${k})" fill="none" stroke="#fff" stroke-width="5">
    <circle cx="32" cy="32" r="17"/>
    <path d="M24 32.5l6 6 11-12" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;
}

const icons = [
  { file: 'icon-192.png', size: 192, rounded: true, scale: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, scale: 1 },
  { file: 'icon-maskable-512.png', size: 512, rounded: false, scale: 0.72 },
  // iOS rounds the corners itself and shows black behind any transparency.
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 0.86 },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const icon of icons) {
  await page.setViewportSize({ width: icon.size, height: icon.size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg(icon.size, icon)}`);
  await writeFile(new URL(icon.file, out), await page.screenshot({ omitBackground: true }));
  console.log(`wrote ${icon.file}`);
}
await browser.close();
