import { describe, expect, it } from 'vitest';
import { defaultPlan, defaultWrapChoice, isWrapUpDue, nextPlanStart, nextRepeatDay, planEnd, rolledFrom, suggestRepeat, wrapFields } from './plan';

describe('the plan', () => {
  it('starts on this week’s Monday and runs 14 days', () => {
    const plan = defaultPlan('2026-12-08');
    expect(plan.start).toBe('2026-12-07');
    expect(planEnd(plan)).toBe('2026-12-20');
    expect(defaultPlan('2026-12-13').start).toBe('2026-12-07');
  });

  it('is due for its wrap-up on its last day', () => {
    const plan = { start: '2026-12-07', length: 14 };
    expect(isWrapUpDue(plan, '2026-12-19')).toBe(false);
    expect(isWrapUpDue(plan, '2026-12-20')).toBe(true);
    expect(nextPlanStart(plan, '2026-12-20')).toBe('2026-12-21');
    expect(nextPlanStart(plan, '2026-12-23')).toBe('2026-12-23');
    expect(nextPlanStart(plan, '2026-12-09')).toBe('2026-12-09');
  });

  it('suggests the backlog for a task carried twice', () => {
    expect(defaultWrapChoice({ carried: 1 })).toBe('carry');
    expect(defaultWrapChoice({ carried: 2 })).toBe('backlog');
    expect(wrapFields({ carried: 1 }, 'carry', 0)).toMatchObject({ day: null, carried: 2 });
    expect(wrapFields({ carried: 0 }, 'drop', 5)).toMatchObject({ closed: true, closeReason: 'not-needed', closedAt: 5 });
  });

  it('marks a late open task with the day it rolled over from', () => {
    const t = { day: '2026-12-07', done: false, closed: false };
    expect(rolledFrom(t, '2026-12-09')).toBe('from Mon');
    expect(rolledFrom(t, '2026-12-20')).toBe('from 7 Dec');
    expect(rolledFrom({ ...t, done: true }, '2026-12-09')).toBeNull();
    expect(rolledFrom(t, '2026-12-07')).toBeNull();
  });
});

describe('repeats', () => {
  it('steps from the task’s day', () => {
    expect(nextRepeatDay('daily', '2026-12-08', '2026-12-08')).toBe('2026-12-09');
    expect(nextRepeatDay('weekly', '2026-12-08', '2026-12-08')).toBe('2026-12-15');
    expect(nextRepeatDay('weekdays', '2026-12-11', '2026-12-11')).toBe('2026-12-14');
    expect(nextRepeatDay('monthly', '2026-01-31', '2026-01-31')).toBe('2026-02-28');
    expect(nextRepeatDay('yearly', '2028-02-29', '2028-02-29')).toBe('2029-02-28');
  });

  it('skips past today when the task was late, and uses today with no day', () => {
    expect(nextRepeatDay('daily', '2026-12-01', '2026-12-08')).toBe('2026-12-09');
    expect(nextRepeatDay('weekly', '2026-12-01', '2026-12-08')).toBe('2026-12-15');
    expect(nextRepeatDay('weekly', null, '2026-12-08')).toBe('2026-12-15');
  });

  it('suggests a repeat when a title keeps coming back', () => {
    const t = (title: string, repeat: 'weekly' | null = null) => ({ title, repeat, createdAt: 0 });
    expect(suggestRepeat('Pay rent', [t('pay rent'), t('Pay rent ')])).toBe(true);
    expect(suggestRepeat('Pay rent', [t('pay rent')])).toBe(false);
    expect(suggestRepeat('Pay rent', [t('pay rent'), t('Pay rent', 'weekly')])).toBe(false);
  });
});
