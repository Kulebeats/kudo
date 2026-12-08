import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '@kudo/shared';
import type { Task } from '../data/hooks';
import { planWeeks, tasksForDay } from './planDays';

const plan = { start: '2026-12-07', length: 14, deleted: false };
const task = (id: string, fields: Partial<Task>): Task => ({ ...DEFAULTS.task(0), id, ...fields }) as Task;

describe('planWeeks', () => {
  it('covers the plan in whole weeks from Monday', () => {
    const weeks = planWeeks(plan, '2026-12-08');
    expect(weeks).toHaveLength(2);
    expect(weeks[0]![0]).toBe('2026-12-07');
    expect(weeks[1]![6]).toBe('2026-12-20');
  });
  it('adds the weeks up to today once the plan has ended', () => {
    const weeks = planWeeks(plan, '2026-12-23');
    expect(weeks).toHaveLength(3);
    expect(weeks.flat()).toContain('2026-12-23');
  });
  it('starts at today when the plan has not begun', () => {
    expect(planWeeks(plan, '2026-12-02')[0]![0]).toBe('2026-11-30');
  });
});

describe('tasksForDay', () => {
  const tasks = [
    task('late', { title: 'Late', day: '2026-12-07' }),
    task('doneMon', { title: 'Done Monday', day: '2026-12-07', done: true }),
    task('today', { title: 'Today', day: '2026-12-08' }),
    task('fri', { title: 'Friday', day: '2026-12-11' }),
    task('closed', { title: 'Closed', day: '2026-12-11', closed: true }),
    task('backlog', { title: 'Backlog', day: '2026-12-11', backlog: true }),
  ];
  const ids = (day: string) => tasksForDay(tasks, day, '2026-12-08', new Set()).map((t) => t.id);
  it('rolls open tasks from earlier days into today', () => expect(ids('2026-12-08').sort()).toEqual(['late', 'today']));
  it('keeps only finished tasks on a past day', () => expect(ids('2026-12-07')).toEqual(['doneMon']));
  it('leaves out closed and backlog tasks', () => expect(ids('2026-12-11')).toEqual(['fri']));
});
