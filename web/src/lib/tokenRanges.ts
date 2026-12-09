import type { QuickToken } from '@kudo/shared';

/** Where each read part sits in the typed text, so it can be coloured behind the words. */
export function tokenRanges(draft: string, tokens: readonly QuickToken[]): { start: number; end: number; type: QuickToken['type'] }[] {
  const taken: { start: number; end: number; type: QuickToken['type'] }[] = [];
  for (const t of tokens) {
    const words = t.text.trim();
    if (!words) continue;
    // Whole words only, as the parser reads them: the day in "call Monica mon" is the last "mon", not the start of "Monica".
    const re = new RegExp(
      '(?<![\\p{L}\\p{N}])' +
        words
          .split(/\s+/)
          .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('\\s+') +
        '(?![\\p{L}\\p{N}])',
      'giu',
    );
    for (let m = re.exec(draft); m; m = re.exec(draft)) {
      const start = m.index;
      const end = start + m[0].length;
      if (!taken.some((r) => start < r.end && end > r.start)) {
        taken.push({ start, end, type: t.type });
        break;
      }
    }
  }
  return taken.sort((a, b) => a.start - b.start);
}
