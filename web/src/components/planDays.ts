import { addDays, mondayOf, planEnd, type PlanData } from '@kudo/shared';
import type { Task } from '../data/hooks';

export function byTimeThenOrder(a: Task, b: Task): number {
  if (a.time && b.time)
    return a.time.localeCompare(b.time) || a.order - b.order;
  if (a.time) return -1;
  if (b.time) return 1;
  return a.order - b.order;
}

/**
 * The plan's days in whole weeks from Monday, so every row of the grid lines up. Today's week is
 * always included: when a plan has ended, or not begun, today still holds the open tasks.
 */
export function planWeeks(plan: PlanData, today: string): string[][] {
  const first = mondayOf(plan.start < today ? plan.start : today);
  const end = planEnd(plan);
  const last = end > today ? end : today;
  const weeks: string[][] = [];
  for (let d = first; d <= last; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return weeks;
}

/**
 * The tasks a day shows. Open tasks from earlier days roll into today, so a past day keeps only
 * what was finished on it; today and later show their open and finished tasks.
 */
export function tasksForDay(tasks: readonly Task[], day: string, today: string, lingering: ReadonlySet<string>): Task[] {
  return tasks
    .filter((t) => {
      if (t.backlog || t.closed || t.day === null) return false;
      const open = !t.done || lingering.has(t.id);
      if (day === today) return t.day === today || (open && t.day < today);
      if (day < today) return t.day === day && t.done;
      return t.day === day;
    })
    .sort((a, b) => Number(a.evening) - Number(b.evening) || Number(a.done) - Number(b.done) || byTimeThenOrder(a, b));
}
