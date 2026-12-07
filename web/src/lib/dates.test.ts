import { describe, expect, it } from 'vitest';
import { longDay } from './dates';

describe('longDay', () => {
  it('writes the weekday, day and month with no comma', () => {
    expect(longDay(new Date(2026, 11, 7))).toBe('Monday 7 December');
    expect(longDay(new Date(2027, 0, 1))).toBe('Friday 1 January');
  });
});
