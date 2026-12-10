import { addDays, dayInText, daysBetween, type Ymd } from './dates.js';
import { tripKey, upcomingTrips, type CalendarEvent } from './calendar.js';
import { MAIL_PROVIDER_NAME, senderGroup, type MailItem } from './mail.js';
import type { PrefsData, Repeat, TaskData } from './model.js';

/**
 * Quiet suggestions. Each comes from a rule over the tasks and the calendar; nothing is added or
 * changed until it is accepted. A suggestion turned down stays turned down (its key is kept), and
 * a whole rule can be switched off.
 */
export const SUGGEST_RULES = ['deadline', 'trip', 'prep', 'stale', 'repeat', 'bill', 'delivery', 'school', 'travel'] as const;
export type SuggestRule = (typeof SUGGEST_RULES)[number];

export const SUGGEST_RULE_TEXT: Record<SuggestRule, { name: string; reads: string }> = {
  deadline: { name: 'Deadlines coming up', reads: 'A task due in the next three days that isn’t planned before its deadline.' },
  trip: { name: 'Trips', reads: 'A trip on your calendar in the next month, for a packing list.' },
  prep: { name: 'Getting ready for events', reads: 'A meeting, appointment or exam on your calendar in the next week.' },
  stale: { name: 'Tasks that keep waiting', reads: 'A task a week past its day, or three weeks in the plan with no day.' },
  repeat: { name: 'Tasks that come back', reads: 'A task you have finished at least twice before that doesn’t repeat.' },
  bill: { name: 'Bills by email', reads: 'A bill, invoice or renewal in your mail, planned three days before it’s due.' },
  delivery: { name: 'Deliveries', reads: 'A parcel or order on its way, from your mail.' },
  school: { name: 'School mail', reads: 'Mail from school that asks for something: a form, a payment, something to bring.' },
  travel: { name: 'Travel bookings', reads: 'A flight, hotel or ticket booking in your mail, for a packing list.' },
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
  | (Base & { rule: 'prep'; event: CalendarEvent; title: string })
  | (Base & { rule: 'bill' | 'delivery' | 'school' | 'travel'; mail: MailItem });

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
  mail?: readonly MailItem[];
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

  // One trip brings a run of mail (ticket, check-in, boarding pass, seat offers), so travel mail
  // from the same sender, for the same day, or (with no date) come the same day, is offered once.
  // The newest stands for the run and takes the travel date it names. A run whose dates are all
  // past is a trip that's over; one with no date at all is only offered while its mail is new.
  // Its key names the trip, not a message, so turning it down (or accepting it) holds after the
  // messages themselves are gone.
  const travel = (input.mail ?? []).filter((m) => m.kind === 'travel');
  const groupOf = (m: MailItem) => [senderGroup(m.from), m.due ?? `r:${m.receivedDay}`];
  const shares = (a: MailItem, b: MailItem) => groupOf(a).some((g) => groupOf(b).includes(g));
  const newest = [...travel].sort((a, b) => (a.receivedDay < b.receivedDay ? 1 : a.receivedDay > b.receivedDay ? -1 : 0));
  const travelPick = new Map<string, { mail: MailItem; key: string }>();
  const travelTaken = new Set<string>();
  const handled = prefs.dismissed.filter((k) => k.startsWith('travel:'));
  for (const m of newest) {
    if (groupOf(m).some((g) => travelTaken.has(g))) continue;
    // Everything linked to it, through any chain of shared senders and days.
    const run = [m];
    for (let i = 0; i < run.length; i++) for (const o of newest) if (!run.includes(o) && shares(o, run[i]!)) run.push(o);
    run.sort((a, b) => newest.indexOf(a) - newest.indexOf(b));
    run.forEach((o) => groupOf(o).forEach((g) => travelTaken.add(g)));
    const dates = run.map((o) => o.due).filter((d): d is Ymd => d !== null);
    const ahead = dates.filter((d) => d >= today).sort();
    if (dates.length && !ahead.length) continue;
    if (!dates.length && daysBetween(m.receivedDay, today) > 3) continue;
    const due = m.due && m.due >= today ? m.due : (ahead[0] ?? null);
    const group = senderGroup(m.from);
    const key = `travel:${group}:${due ?? `~${m.receivedDay.slice(0, 7)}`}`;
    // With no date, a trip from the same sender already dealt with, still to come or this month, covers it.
    const covers = (k: string) => {
      if (!k.startsWith(`travel:${group}:`)) return false;
      const when = k.slice(group.length + 8);
      return when.startsWith('~') ? when === `~${m.receivedDay.slice(0, 7)}` : when >= today;
    };
    if (!due && handled.some(covers)) continue;
    travelPick.set(m.id, { mail: { ...m, due }, key });
  }

  for (const raw of input.mail ?? []) {
    const pick = raw.kind === 'travel' ? travelPick.get(raw.id) : undefined;
    if (raw.kind === 'travel' && !pick) continue;
    const m = pick?.mail ?? raw;
    // Past its due date, or a delivery from days ago: most likely dealt with already.
    if ((m.due && m.due < today) || (m.kind === 'delivery' && daysBetween(m.receivedDay, today) > 3)) continue;
    const why =
      m.kind === 'bill'
        ? m.due && m.due >= today
          ? `Due ${dayInText(m.due, today)}. A task to pay it, three days before?`
          : 'A task to pay it?'
        : m.kind === 'delivery'
          ? 'A reminder to look out for it today?'
          : m.kind === 'travel'
            ? m.due && m.due >= today
              ? `Travel date: ${dayInText(m.due, today)}. A packing list, due the day before?`
              : 'A packing list for it?'
            : m.due && m.due >= today
            ? `Needed by ${dayInText(m.due, today)}. A task for it?`
            : 'A task for it?';
    const got = daysBetween(m.receivedDay, today) <= 0 ? 'today' : dayInText(m.receivedDay, today);
    out.push({ rule: m.kind, key: pick?.key ?? `mail:${m.id}`, mail: m, why: `In ${MAIL_PROVIDER_NAME[m.provider]}, ${got}. ${why}` });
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
