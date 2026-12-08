import { addDays, daysBetween, fromYmd, toYmd, type Ymd } from './dates.js';
import type { PlanData, Repeat, TaskData } from './model.js';

// The plan: a stretch of days (14 by default) that tasks are planned into, then wrapped up.

/** The Monday on or before a day. */
export function mondayOf(day: Ymd): Ymd {
  return addDays(day, -((fromYmd(day).getDay() + 6) % 7));
}

/** With no plan saved yet, the plan starts on this week's Monday. */
export function defaultPlan(today: Ymd): PlanData {
  return { start: mondayOf(today), length: 14, deleted: false };
}

export function planEnd(plan: Pick<PlanData, 'start' | 'length'>): Ymd {
  return addDays(plan.start, plan.length - 1);
}

export function planDays(plan: Pick<PlanData, 'start' | 'length'>): Ymd[] {
  return Array.from({ length: plan.length }, (_, i) => addDays(plan.start, i));
}

/** Day 1 to the plan's length, or past it (wrap-up due) when the plan is over. */
export function planDayNumber(plan: Pick<PlanData, 'start' | 'length'>, today: Ymd): number {
  return daysBetween(plan.start, today) + 1;
}

export const isWrapUpDue = (plan: Pick<PlanData, 'start' | 'length'>, today: Ymd): boolean => today >= planEnd(plan);

/** Tasks the plan counts: not in the backlog, and planned inside it or not planned yet. */
export function inPlan(t: Pick<TaskData, 'backlog' | 'day' | 'deleted'>, plan: Pick<PlanData, 'start' | 'length'>): boolean {
  if (t.backlog || t.deleted) return false;
  return t.day === null || (t.day >= plan.start && t.day <= planEnd(plan)) || t.day < plan.start;
}

/** Where an unfinished task goes at the wrap-up. */
export type WrapChoice = 'carry' | 'backlog' | 'drop';

/** Carried twice already: the wrap-up suggests the backlog instead. */
export const defaultWrapChoice = (t: Pick<TaskData, 'carried'>): WrapChoice => (t.carried >= 2 ? 'backlog' : 'carry');

/** The fields a wrap-up choice changes. */
export function wrapFields(t: Pick<TaskData, 'carried'>, choice: WrapChoice, now: number): Partial<TaskData> {
  if (choice === 'carry') return { day: null, time: null, evening: false, carried: t.carried + 1 };
  if (choice === 'backlog') return { backlog: true, day: null, time: null, evening: false };
  return { closed: true, closedAt: now, closeReason: 'not-needed', closeNote: 'Dropped at the wrap-up' };
}

/** The next plan starts the day after this one ends, or today if that day has passed. */
export function nextPlanStart(plan: Pick<PlanData, 'start' | 'length'>, today: Ymd): Ymd {
  // Wrapping up early starts the next plan today, so today is never left outside a plan.
  if (today < planEnd(plan)) return today;
  const next = addDays(planEnd(plan), 1);
  return next > today ? next : today;
}

function step(day: Ymd, repeat: Repeat): Ymd {
  const d = fromYmd(day);
  switch (repeat) {
    case 'daily':
      return addDays(day, 1);
    case 'weekdays': {
      const wd = d.getDay();
      return addDays(day, wd === 5 ? 3 : wd === 6 ? 2 : 1);
    }
    case 'weekly':
      return addDays(day, 7);
    case 'monthly':
    case 'yearly': {
      const months = repeat === 'monthly' ? 1 : 12;
      const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
      const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(d.getDate(), last));
      return toYmd(target);
    }
  }
}

/**
 * The day of the next copy of a repeating task once this one is done: one step on from its day,
 * and on past today if it was late, so a missed daily task does not come back in the past.
 */
export function nextRepeatDay(repeat: Repeat, day: Ymd | null, today: Ymd): Ymd {
  let next = step(day ?? today, repeat);
  for (let i = 0; next <= today && i < 3700; i++) next = step(next, repeat);
  return next;
}

/** "from Mon" for an open task whose day has passed: it rolled over into today. */
export function rolledFrom(t: Pick<TaskData, 'day' | 'done' | 'closed'>, today: Ymd): string | null {
  if (!t.day || t.done || t.closed || t.day >= today) return null;
  const days = daysBetween(t.day, today);
  const d = fromYmd(t.day);
  if (days < 7) return `from ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]}`;
  return `from ${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
}

/** A title added again and again without a repeat: worth suggesting one. */
export function suggestRepeat(title: string, earlier: readonly Pick<TaskData, 'title' | 'repeat' | 'createdAt'>[]): boolean {
  const key = title.trim().toLowerCase();
  if (!key) return false;
  const same = earlier.filter((t) => t.title.trim().toLowerCase() === key);
  return same.length >= 2 && same.every((t) => t.repeat === null);
}
