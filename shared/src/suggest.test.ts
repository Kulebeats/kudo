import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from './calendar.js';
import { checkFields, DEFAULTS, type TaskData } from './model.js';
import type { MailItem } from './mail.js';
import { repeatFromGaps, suggestions, SUGGEST_RULES } from './suggest.js';

const DAY = 86_400_000;
const today = '2026-12-08';
const now = new Date(2026, 11, 8, 12).getTime();
let n = 0;
const task = (over: Partial<TaskData>) => ({ ...DEFAULTS.task(now), id: `t${n++}`, title: 'Something', ...over });
const ev = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e',
  calendarId: 'c',
  title: 'Event',
  startDay: '2026-12-10',
  endDay: '2026-12-10',
  start: '10:00',
  end: '11:00',
  location: null,
  ...over,
});
const prefs: { tripsHandled: string[]; dismissed: string[]; muted: string[] } = { tripsHandled: [], dismissed: [], muted: [] };
const run = (tasks: ReturnType<typeof task>[], events: CalendarEvent[] = [], p = prefs) => suggestions({ tasks, events, today, prefs: p, now });

describe('suggestions', () => {
  it('flags a deadline in three days that is not planned before it', () => {
    const late = task({ title: 'Send the form', deadline: '2026-12-10', day: '2026-12-12' });
    const fine = task({ deadline: '2026-12-10', day: '2026-12-09' });
    const far = task({ deadline: '2026-12-20' });
    const backlog = task({ deadline: '2026-12-09', backlog: true });
    const got = run([late, fine, far, backlog]).filter((s) => s.rule === 'deadline');
    expect(got.map((s) => s.key)).toEqual([`deadline:${late.id}:2026-12-10`, `deadline:${backlog.id}:2026-12-09`]);
    expect(got[1]!.why).toBe('Due tomorrow. It’s in the backlog.');
  });

  it('offers a trip and a get-ready task for events that need one', () => {
    const got = run([task({ title: 'Get ready for Budget review' })], [
      ev({ id: 'trip', title: 'Holiday', startDay: '2026-12-20', endDay: '2026-12-27', start: null, end: null }),
      ev({ id: 'm', title: 'Budget review' }),
      ev({ id: 'd', title: 'Dentist', startDay: '2026-12-11', endDay: '2026-12-11', start: '14:30' }),
      ev({ id: 'lunch', title: 'Lunch' }),
      ev({ id: 'today', title: 'Interview', startDay: today, endDay: today }),
    ]);
    expect(got.map((s) => s.rule + ':' + (s.rule === 'trip' || s.rule === 'prep' ? s.event.id : ''))).toEqual(['trip:trip', 'prep:d']);
    const prep = got[1]!;
    expect(prep.rule === 'prep' && prep.title).toBe('Get ready for Dentist');
  });

  it('nudges tasks that keep waiting, but not ones in the backlog', () => {
    const old = task({ day: '2026-11-30' });
    const recent = task({ day: '2026-12-05' });
    const undated = task({ createdAt: now - 22 * DAY });
    const parked = task({ day: '2026-11-01', backlog: true });
    const got = run([old, recent, undated, parked]).filter((s) => s.rule === 'stale');
    expect(got.map((s) => s.key)).toEqual([`stale:${old.id}:2026-11-30`, `stale:${undated.id}:none`]);
    expect(got[1]!.why).toContain('3 weeks');
  });

  it('suggests a repeat for a task finished twice before, once per title', () => {
    const done = [task({ title: 'Water plants', done: true, doneAt: now - 14 * DAY }), task({ title: 'water plants ', done: true, doneAt: now - 7 * DAY })];
    const got = run([...done, task({ title: 'Water plants' }), task({ title: 'Water plants' })]).filter((s) => s.rule === 'repeat');
    expect(got).toHaveLength(1);
    expect(got[0]!.rule === 'repeat' && got[0]!.repeat).toBe('weekly');
    expect(run([...done, task({ title: 'Water plants', repeat: 'weekly' })]).filter((s) => s.rule === 'repeat')).toHaveLength(0);
  });

  it('leaves out what was turned down and rules switched off', () => {
    const late = task({ deadline: '2026-12-09' });
    const old = task({ day: '2026-11-20' });
    expect(run([late, old], [], { ...prefs, dismissed: [`deadline:${late.id}:2026-12-09`] }).map((s) => s.rule)).toEqual(['stale']);
    expect(run([late, old], [], { ...prefs, muted: ['stale'] }).map((s) => s.rule)).toEqual(['deadline']);
  });

  it('keeps keys short enough for synced prefs', () => {
    const got = run([], [ev({ id: 'x'.repeat(295), title: 'Board meeting', startDay: '2026-12-10', endDay: '2026-12-10' })]);
    expect(got[0]!.key.length).toBe(300);
    expect(checkFields('prefs', { dismissed: [got[0]!.key] })).toBeUndefined();
    expect(run([], [ev({ id: 'x'.repeat(295), title: 'Board meeting' })], { ...prefs, dismissed: [got[0]!.key] })).toHaveLength(0);
  });

  it('reads repeats from the gaps between finishes', () => {
    expect(repeatFromGaps([0, DAY, 2 * DAY])).toBe('daily');
    expect(repeatFromGaps([0, 7 * DAY, 15 * DAY])).toBe('weekly');
    expect(repeatFromGaps([0, 30 * DAY, 61 * DAY])).toBe('monthly');
  });

  it('turns picked-out mail into suggestions, leaving out what is past', () => {
    const m = (over: Partial<MailItem>): MailItem => ({
      id: 'acc:1', accountId: 'acc', provider: 'microsoft', kind: 'bill', from: 'City Power <b@power.example>',
      subject: 'December bill', preview: '', receivedDay: '2026-12-07', link: null, due: '2026-12-15', ...over,
    });
    const mail = [m({}), m({ id: 'acc:2', due: '2026-12-01' }), m({ id: 'acc:3', kind: 'delivery', due: null, receivedDay: '2026-12-01' }), m({ id: 'acc:4', kind: 'school', due: null, receivedDay: today })];
    const got = suggestions({ tasks: [], events: [], mail, today, prefs, now });
    expect(got.map((s) => [s.rule, s.key, s.why])).toEqual([
      ['bill', 'mail:acc:1', 'In Outlook, yesterday. Due Tue 15 Dec. A task to pay it, three days before?'],
      ['school', 'mail:acc:4', 'In Outlook, today. A task for it?'],
    ]);
    expect(suggestions({ tasks: [], events: [], mail, today, prefs: { ...prefs, muted: ['bill'] }, now }).map((s) => s.rule)).toEqual(['school']);
  });

  it('offers one packing list for a run of travel mail, with the date any of them names', () => {
    const m = (id: string, over: Partial<MailItem>): MailItem => ({
      id, accountId: 'g', provider: 'google', kind: 'travel', from: 'Airline <noreply@flyair.example>',
      subject: 'Online check-in', preview: '', receivedDay: '2026-12-07', link: null, due: null, ...over,
    });
    const mail = [
      m('g:1', { subject: 'E-ticket', receivedDay: '2026-12-01', due: '2026-12-11' }),
      m('g:2', { subject: 'Online check-in', receivedDay: today }),
      m('g:3', { from: 'stepup@mail.flyair.example', subject: 'Your trip to Johannesburg', receivedDay: '2026-12-06' }),
      m('g:6', { from: 'Agent <no-reply@agent.example>', subject: 'Boarding pass', receivedDay: '2026-12-05', due: '2026-12-11' }),
      m('g:4', { from: 'Lodge <b@lodge.example>', subject: 'Your stay is confirmed', due: '2026-12-20' }),
      m('g:5', { from: 'Old <a@old.example>', subject: 'Your trip', due: '2026-12-01' }),
    ];
    const got = suggestions({ tasks: [], events: [], mail, today, prefs, now });
    expect(got.map((s) => [s.rule, s.key, s.why])).toEqual([
      ['travel', 'travel:flyair:2026-12-11', 'In Gmail, today. Travel date: Fri. A packing list, due the day before?'],
      ['travel', 'travel:lodge:2026-12-20', 'In Gmail, yesterday. Travel date: Sun 20 Dec. A packing list, due the day before?'],
    ]);
    expect(got[0]!.rule === 'travel' && got[0]!.mail).toMatchObject({ id: 'g:2', due: '2026-12-11' });
    const later = (dismissed: string[], left = mail) => suggestions({ tasks: [], events: [], mail: left, today, prefs: { ...prefs, dismissed }, now }).map((s) => s.key);
    expect(later(['travel:flyair:2026-12-11'])).toEqual(['travel:lodge:2026-12-20']);
    // Once the dated ticket is gone from the mail kept, the undated reminder is still covered.
    const undated = mail.filter((x) => x.id !== 'g:1' && x.id !== 'g:6');
    expect(later([], undated)).toContain('travel:flyair:~2026-12');
    expect(later(['travel:flyair:2026-12-11'], undated)).toEqual(['travel:lodge:2026-12-20']);
    expect(later(['travel:flyair:2026-11-02'], undated)).toContain('travel:flyair:~2026-12');
  });

  it('leaves out trips that are over, and joins undated mail that came the same day', () => {
    const m = (id: string, over: Partial<MailItem>): MailItem => ({
      id, accountId: 'g', provider: 'google', kind: 'travel', from: 'Airline <noreply@flyair.example>',
      subject: 'Online check-in', preview: '', receivedDay: today, link: null, due: null, ...over,
    });
    const keys = (mail: MailItem[]) => suggestions({ tasks: [], events: [], mail, today, prefs, now }).map((s) => s.key);
    // An undated reminder from an airline whose dated mail is all past belongs to that past trip.
    expect(keys([m('a:1', { from: 'Other <x@other.example>', receivedDay: '2026-12-04', due: '2026-12-06' }), m('a:2', { from: 'Other <x@other.example>', receivedDay: '2026-12-07' })])).toEqual([]);
    // Undated mail is only offered while it's new.
    expect(keys([m('a:3', { receivedDay: '2026-11-30' })])).toEqual([]);
    expect(keys([m('a:4', { receivedDay: '2026-12-06' })])).toEqual(['travel:flyair:~2026-12']);
    // A boarding pass from a booking agent and a check-in from the airline, both today, are one trip.
    expect(keys([m('a:5', {}), m('a:6', { from: 'Agent <no-reply@agent.example>', subject: 'Boarding pass' })])).toHaveLength(1);
    // ...and take the date an older mail from either of them names, whichever is read first.
    const linked = [m('a:7', {}), m('a:8', { from: 'Agent <no-reply@agent.example>' }), m('a:9', { from: 'Agent <no-reply@agent.example>', receivedDay: '2026-12-01', due: '2026-12-11' })];
    expect(keys(linked)).toEqual(['travel:flyair:2026-12-11']);
    expect(keys([linked[1]!, linked[0]!, linked[2]!])).toEqual(['travel:agent:2026-12-11']);
  });

  it('accepts exactly these rules in synced prefs', () => {
    expect(checkFields('prefs', { muted: [...SUGGEST_RULES] })).toBeUndefined();
    expect(checkFields('prefs', { muted: ['mail'] })).toBeDefined();
  });
});
