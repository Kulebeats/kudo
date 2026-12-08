import { addDays, dayInText, daysBetween, type Ymd } from './dates.js';
import { tripKey, upcomingTrips, type CalendarEvent } from './calendar.js';
import type { PrefsData, Repeat, TaskData } from './model.js';

/**
 * Quiet suggestions. Each comes from a rule over the tasks and the calendar; nothing is added or
 * changed until it is accepted. A suggestion turned down stays turned down (its key is kept), and
 * a whole rule can be switched off.
 */
export const SUGGEST_RULES = ['deadline', 'trip', 'prep', 'stale', 'repeat'] as const;
export type SuggestRule = (typeof SUGGEST_RULES)[number];

export const SUGGEST_RULE_TEXT: Record<SuggestRule, { name: string; reads: string }> = {
  deadline: { name: 'Deadlines coming up', reads: 'A task due in the next three days that isn’t planned before its deadline.' },
  trip: { name: 'Trips', reads: 'A trip on your calendar in the next month, for a packing list.' },
  prep: { name: 'Getting ready for events', reads: 'A meeting, appointment or exam on your calendar in the next week.' },
  stale: { name: 'Tasks that keep waiting', reads: 'A task a week past its day, or three weeks in the plan with no day.' },
  repeat: { name: 'Tasks that come back', reads: 'A task you have finished at least twice before that doesn’t repeat.' },
};

type TaskLike = TaskData & { id: string };

interface Base {
  key: string;
  why: string;
}
export type Suggestion =
  | (Base & { rule: 'deadline'; task: TaskLike })
  | (Base & { rule: 'stale'; task: TaskLike })
  | (Base & { rule: 'repeat'; task: TaskLike; repeat: Repeat })
  | (Base & { rule: 'trip'; event: CalendarEvent })
  | (Base & { rule: 'prep'; event: CalendarEvent; title: string });

const PREP_WORDS = /\b(meeting|review|interview|presentation|present|pitch|exam|appointment|dentist|doctor|clinic|workshop|talk|board|training|webinar|demo|hearing|viva|defen[cs]e)\b/i;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const open = (t: TaskLike) => !t.deleted && !t.done && !t.closed;
const DAY_MS = 86_400_000;
const REPEAT_WORD: Record<Repeat, string> = { daily: 'every day', weekdays: 'every weekday', weekly: 'every week', monthly: 'every month', yearly: 'every year' };

/** The repeat that fits the gaps between earlier finishes: daily, weekly or monthly. */
export function repeatFromGaps(times: readonly number[]): Repeat {
  const sorted = [...times].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((t, i) => (t - sorted[i]!) / DAY_MS);
  if (!gaps.length) return 'weekly';
  const mid = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  return mid <= 2 ? 'daily' : mid <= 12 ? 'weekly' : 'monthly';
}

export function suggestions(input: {
  tasks: readonly TaskLike[];
  events: readonly CalendarEvent[];
  today: Ymd;
  prefs: Pick<PrefsData, 'tripsHandled' | 'dismissed' | 'muted'>;
  now: number;
}): Suggestion[] {
  const { tasks, events, today, prefs, now } = input;
  const out: Suggestion[] = [];
  const live = tasks.filter((t) => !t.deleted);
  const openTasks = live.filter(open);

  for (const t of openTasks) {
    if (t.deadline && t.deadline >= today && daysBetween(today, t.deadline) <= 3 && (t.day === null || t.day > t.deadline)) {
      const where = t.backlog ? 'It’s in the backlog' : t.day === null ? 'It has no day yet' : `It’s planned for ${dayInText(t.day, today)}`;
      out.push({ rule: 'deadline', key: `deadline:${t.id}:${t.deadline}`, task: t, why: `Due ${dayInText(t.deadline, today)}. ${where}.` });
    }
  }

  for (const e of upcomingTrips(events, today, prefs.tripsHandled)) {
    out.push({ rule: 'trip', key: `trip:${tripKey(e)}`, event: e, why: `${e.title} starts ${dayInText(e.startDay, today)}. A packing list, due the day before?` });
  }

  const titles = openTasks.map((t) => norm(t.title));
  const week = addDays(today, 7);
  for (const e of events) {
    if (e.start === null || e.endDay !== e.startDay || e.startDay <= today || e.startDay > week || !PREP_WORDS.test(e.title)) continue;
    const name = norm(e.title);
    if (titles.some((t) => t.includes(name))) continue;
    out.push({
      rule: 'prep',
      key: `prep:${tripKey(e)}`,
      event: e,
      title: `Get ready for ${e.title}`.slice(0, 500),
      why: `${e.title} is ${dayInText(e.startDay, today)} at ${e.start}. A task the day before to get ready?`,
    });
  }

  for (const t of openTasks) {
    if (t.backlog) continue;
    if (t.day !== null && daysBetween(t.day, today) >= 7) {
      out.push({ rule: 'stale', key: `stale:${t.id}:${t.day}`, task: t, why: `Planned for ${dayInText(t.day, today)}, ${daysBetween(t.day, today)} days ago. Do it today, or move it to the backlog?` });
    } else if (t.day === null && now - t.createdAt >= 21 * DAY_MS) {
      out.push({ rule: 'stale', key: `stale:${t.id}:none`, task: t, why: `In the plan for ${Math.floor((now - t.createdAt) / (7 * DAY_MS))} weeks with no day. Pick a day, or move it to the backlog?` });
    }
  }

  const finished = new Map<string, number[]>();
  for (const t of live) if (t.done && t.doneAt !== null) finished.set(norm(t.title), [...(finished.get(norm(t.title)) ?? []), t.doneAt]);
  const offered = new Set<string>();
  for (const t of openTasks) {
    const name = norm(t.title);
    const done = finished.get(name);
    if (t.repeat !== null || !done || done.length < 2 || offered.has(name)) continue;
    if (live.some((x) => x.repeat !== null && norm(x.title) === name)) continue;
    offered.add(name);
    const repeat = repeatFromGaps(done);
    out.push({ rule: 'repeat', key: `repeat:${name}`.slice(0, 300), task: t, repeat, why: `Finished ${done.length} times before. Make it repeat ${REPEAT_WORD[repeat]}?` });
  }

  const muted = new Set(prefs.muted);
  const dismissed = new Set(prefs.dismissed);
  // Keys are kept in synced prefs, which take up to 300 characters each.
  return out
    .map((s) => ({ ...s, key: s.key.slice(0, 300) }))
    .filter((s) => !muted.has(s.rule) && !dismissed.has(s.key))
    .slice(0, 50);
}

export const repeatWord = (r: Repeat): string => REPEAT_WORD[r];
