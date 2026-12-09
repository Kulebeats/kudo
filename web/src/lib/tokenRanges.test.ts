import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from '@kudo/shared';
import { tokenRanges } from './tokenRanges';

const ctx = { today: '2026-12-09', lists: [], kinds: [] };

describe('tokenRanges', () => {
  it('colours the words the parser read, not the same letters inside another word', () => {
    const text = 'call Monica mon';
    const parsed = parseQuickAdd(text, ctx);
    const ranges = tokenRanges(text, parsed.tokens);
    expect(ranges.map((r) => text.slice(r.start, r.end))).toEqual(['mon']);
    expect(ranges[0]!.start).toBe(12);
  });

  it('finds several parts in order', () => {
    const text = 'pay rent fri 3pm every month';
    const ranges = tokenRanges(text, parseQuickAdd(text, ctx).tokens);
    expect(ranges.map((r) => [text.slice(r.start, r.end), r.type])).toEqual([
      ['fri', 'day'],
      ['3pm', 'time'],
      ['every month', 'repeat'],
    ]);
  });
});
