import { addDays, dayLabel, type Ymd } from './dates.js';
import type { PlanData, PrefsData, Reminder, RemindAgain, TaskData } from './model.js';
import { planDayNumber, planEnd } from './plan.js';

/** A wall-clock minute in the owner's time zone. Compared as "YYYY-MM-DDTHH:MM" strings. */
export interface LocalMoment {
  day: Ymd;
  time: string;
}

export const stamp = (m: LocalMoment): string => `${m.day}T${m.time}`;

/** The wall-clock minute that a moment falls on in a time zone. */
export function localMoment(at: number, timeZone: string): LocalMoment {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(at));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

/** A notification to send. The key is unique per alert, so the same one is never sent twice. */
export interface Alert {
  key: string;
  title: string;
  body: string;
  /** The page to open when the notification is tapped. */
  url: string;
  at: string;
}

type Task = TaskData & { id: string };

/** A task with no time is reminded at 9:00, or 18:00 when it is for the evening. */
const DEFAULT_TIME = '09:00';
const EVENING_TIME = '18:00';
/** Deadline warnings go out at this time the day before. */
export const DEADLINE_WARNING_AT = '09:00';

/** The moment some minutes earlier (or later, for a negative number). */
function minus(m: LocalMoment, minutes: number): LocalMoment {
  const [h, min] = m.time.split(':').map(Number) as [number, number];
  let total = h * 60 + min - minutes;
  let day = m.day;
  while (total < 0) {
    total += 24 * 60;
    day = addDays(day, -1);
  }
  while (total >= 24 * 60) {
    total -= 24 * 60;
    day = addDays(day, 1);
  }
  return { day, time: `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}` };
}

const isOpen = (t: Task) => !t.done && !t.closed && !t.deleted;

function momentFor(day: Ymd, time: string, reminder: Exclude<Reminder, 'none'>): LocalMoment {
  const at = { day, time };
  switch (reminder) {
    case 'at-time':
      return at;
    case '10-min':
      return minus(at, 10);
    case '30-min':
      return minus(at, 30);
    case '1-hour':
      return minus(at, 60);
    case '2-hours':
      return minus(at, 120);
    case 'day-before':
      return { day: addDays(day, -1), time };
    case '2-days-before':
      return { day: addDays(day, -2), time };
  }
}

/** When a task's own reminder goes off, or null when it has none or no day. */
export function taskAlertMoment(t: Pick<TaskData, 'day' | 'time' | 'evening' | 'reminder'>): LocalMoment | null {
  if (!t.day || t.reminder === 'none') return null;
  return momentFor(t.day, t.time ?? (t.evening ? EVENING_TIME : DEFAULT_TIME), t.reminder);
}

/** Reminders that come back stop at this time on the day of the last reminder. */
export const REMIND_AGAIN_UNTIL = '22:00';
/** A guard only: every 30 minutes from midnight to 22:00 is 44. */
const MAX_AGAIN = 48;
const AGAIN_MINUTES: Record<RemindAgain, number> = { '30-min': 30, '1-hour': 60, '3-hours': 180 };

export interface TaskMoment extends LocalMoment {
  /** A reminder coming back because the task is still open. */
  again: boolean;
}

/**
 * Every moment a task reminds: the first reminder, any more, and the ones that come back until it is
 * done. Sorted, with no minute twice.
 */
export function taskAlertMoments(t: Pick<TaskData, 'day' | 'time' | 'evening' | 'reminder' | 'moreReminders' | 'remindAgain'>): TaskMoment[] {
  // The extra ones hang off the first: with no first reminder, the task does not remind at all.
  if (!t.day || t.reminder === 'none') return [];
  const time = t.time ?? (t.evening ? EVENING_TIME : DEFAULT_TIME);
  const kinds = [t.reminder, ...(t.moreReminders ?? [])].filter((r): r is Exclude<Reminder, 'none'> => r !== 'none');
  const byStamp = new Map<string, TaskMoment>();
  for (const r of kinds) {
    const m = momentFor(t.day, time, r);
    byStamp.set(stamp(m), { ...m, again: false });
  }
  if (t.remindAgain && byStamp.size) {
    const last = [...byStamp.values()].sort((a, b) => stamp(a).localeCompare(stamp(b))).at(-1)!;
    const step = AGAIN_MINUTES[t.remindAgain];
    const until = `${last.day}T${REMIND_AGAIN_UNTIL}`;
    let m: LocalMoment = last;
    for (let i = 0; i < MAX_AGAIN; i++) {
      m = minus(m, -step);
      if (stamp(m) > until) break;
      if (!byStamp.has(stamp(m))) byStamp.set(stamp(m), { ...m, again: true });
    }
  }
  return [...byStamp.values()].sort((a, b) => stamp(a).localeCompare(stamp(b)));
}

/** "today", "tomorrow" and "yesterday" in lower case mid-sentence; weekday and date names stay as they are. */
function relative(day: Ymd, today: Ymd): string {
  const label = dayLabel(day, today);
  return /^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function planLine(plan: PlanData, day: Ymd): string {
  const n = planDayNumber(plan, day);
  if (n < 1 || n > plan.length) return '';
  return day === planEnd(plan) ? `Last day of the plan.` : `Day ${n} of ${plan.length}.`;
}

function morningSummary(tasks: readonly Task[], plan: PlanData, day: Ymd, time: string): Alert {
  const live = tasks.filter((t) => isOpen(t) && !t.backlog);
  const today = live.filter((t) => t.day === day).length;
  const late = live.filter((t) => t.day !== null && t.day < day).length;
  const due = live.filter((t) => t.deadline === day).length;
  const parts = [
    late ? `${plural(late, 'task')} from earlier days.` : '',
    due ? `${plural(due, 'deadline')} today.` : '',
    planLine(plan, day),
  ].filter(Boolean);
  return {
    key: `morning:${day}`,
    title: today ? `Today: ${today} planned` : 'Nothing planned for today',
    body: parts.join(' ') || 'Open Lelo to plan the day.',
    url: '/',
    at: `${day}T${time}`,
  };
}

function eveningNudge(tasks: readonly Task[], plan: PlanData, day: Ymd, time: string): Alert {
  const live = tasks.filter((t) => isOpen(t) && !t.backlog);
  const tomorrow = addDays(day, 1);
  const planned = live.filter((t) => t.day === tomorrow).length;
  const undated = live.filter((t) => t.day === null).length;
  const parts = [
    undated ? `${plural(undated, 'task has', 'tasks have')} no day yet.` : '',
    tomorrow === planEnd(plan) ? 'Tomorrow is the last day of the plan.' : '',
    'Tap to plan tomorrow.',
  ].filter(Boolean);
  return {
    key: `evening:${day}`,
    title: planned ? `Tomorrow: ${planned} planned` : 'Nothing planned for tomorrow',
    body: parts.join(' '),
    url: '/',
    at: `${day}T${time}`,
  };
}

/**
 * Every alert whose moment falls after `from` and up to and including `to`. The server calls this each
 * minute with the minutes since its last look, so an alert is due exactly once.
 */
export function dueAlerts(input: { tasks: readonly Task[]; prefs: PrefsData; plan: PlanData; from: LocalMoment; to: LocalMoment }): Alert[] {
  const { tasks, prefs, plan } = input;
  const lo = stamp(input.from);
  const hi = stamp(input.to);
  const inWindow = (m: LocalMoment) => stamp(m) > lo && stamp(m) <= hi;
  const alerts: Alert[] = [];

  if (prefs.taskAlerts) {
    for (const t of tasks) {
      if (!isOpen(t) || t.backlog) continue;
      for (const m of taskAlertMoments(t)) {
        if (!inWindow(m)) continue;
        const when = dayLabel(t.day!, m.day);
        const said = t.time ? `${when} at ${t.time}` : t.evening ? `${when}, this evening` : when;
        alerts.push({
          // The moment it goes off is the key, so moving the task (or making it an evening one) sets it again.
          key: `task:${t.id}:${stamp(m)}`,
          title: t.title,
          body: m.again ? `Still to do. ${said}` : said,
          url: `/?task=${encodeURIComponent(t.id)}`,
          at: stamp(m),
        });
      }
    }
  }

  for (let day = input.from.day; day <= input.to.day; day = addDays(day, 1)) {
    if (prefs.morning && inWindow({ day, time: prefs.morningAt })) alerts.push(morningSummary(tasks, plan, day, prefs.morningAt));
    if (prefs.evening && inWindow({ day, time: prefs.eveningAt })) alerts.push(eveningNudge(tasks, plan, day, prefs.eveningAt));
    if (prefs.deadlines && inWindow({ day, time: DEADLINE_WARNING_AT })) {
      const tomorrow = addDays(day, 1);
      for (const t of tasks) {
        if (!isOpen(t) || t.deadline !== tomorrow) continue;
        alerts.push({
          key: `deadline:${t.id}:${t.deadline}`,
          title: `Due tomorrow: ${t.title}`,
          body: t.day ? `Planned for ${relative(t.day, day)}.` : 'It has no day yet.',
          url: `/?task=${encodeURIComponent(t.id)}`,
          at: `${day}T${DEADLINE_WARNING_AT}`,
        });
      }
    }
  }
  return alerts.sort((a, b) => a.at.localeCompare(b.at));
}
