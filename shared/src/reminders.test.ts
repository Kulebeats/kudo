import { describe, expect, it } from 'vitest';
import { DEFAULTS, type TaskData } from './model.js';
import { dueAlerts, localMoment, taskAlertMoment, taskAlertMoments } from './reminders.js';

const prefs = DEFAULTS.prefs(0);
const plan = { start: '2026-12-07', length: 14, deleted: false };
const task = (id: string, f: Partial<TaskData>) => ({ ...DEFAULTS.task(0), title: id, id, ...f });
const at = (day: string, time: string) => ({ day, time });

describe('localMoment', () => {
  it('reads the wall clock in the given zone', () => {
    // 06:00 UTC is 08:00 in Lusaka.
    expect(localMoment(Date.UTC(2026, 11, 8, 6, 0), 'Africa/Lusaka')).toEqual({ day: '2026-12-08', time: '08:00' });
    expect(localMoment(Date.UTC(2026, 11, 8, 23, 30), 'Africa/Lusaka')).toEqual({ day: '2026-12-09', time: '01:30' });
  });
});

describe('taskAlertMoment', () => {
  it('needs a day and a reminder', () => {
    expect(taskAlertMoment({ day: null, time: '10:00', evening: false, reminder: 'at-time' })).toBeNull();
    expect(taskAlertMoment({ day: '2026-12-08', time: '10:00', evening: false, reminder: 'none' })).toBeNull();
  });
  it('works back from the task time, across midnight too', () => {
    expect(taskAlertMoment({ day: '2026-12-08', time: '10:00', evening: false, reminder: '10-min' })).toEqual(at('2026-12-08', '09:50'));
    expect(taskAlertMoment({ day: '2026-12-08', time: '00:30', evening: false, reminder: '1-hour' })).toEqual(at('2026-12-07', '23:30'));
    expect(taskAlertMoment({ day: '2026-12-08', time: null, evening: false, reminder: 'day-before' })).toEqual(at('2026-12-07', '09:00'));
    expect(taskAlertMoment({ day: '2026-12-08', time: null, evening: true, reminder: 'at-time' })).toEqual(at('2026-12-08', '18:00'));
  });
});

describe('taskAlertMoments', () => {
  const base = { day: '2026-12-08', time: '10:00', evening: false, reminder: 'at-time' as const, moreReminders: [], remindAgain: null };
  it('adds the extra reminders, sorted and without the same minute twice', () => {
    const ms = taskAlertMoments({ ...base, moreReminders: ['day-before', '30-min', 'at-time'] });
    expect(ms.map((m) => `${m.day} ${m.time}`)).toEqual(['2026-12-07 10:00', '2026-12-08 09:30', '2026-12-08 10:00']);
    expect(ms.every((m) => !m.again)).toBe(true);
  });
  it('comes back after the last reminder until 22:00 that day', () => {
    const ms = taskAlertMoments({ ...base, time: '18:00', remindAgain: '1-hour' });
    expect(ms.map((m) => m.time)).toEqual(['18:00', '19:00', '20:00', '21:00', '22:00']);
    expect(ms.filter((m) => m.again)).toHaveLength(4);
  });
  it('does not come back without a reminder to start from', () => {
    expect(taskAlertMoments({ ...base, reminder: 'none', remindAgain: '30-min' })).toEqual([]);
  });
});

describe('dueAlerts', () => {
  const tasks = [
    task('Call the bank', { day: '2026-12-08', time: '10:00', reminder: 'at-time' }),
    task('Finished', { day: '2026-12-08', time: '10:00', reminder: 'at-time', done: true }),
    task('Late one', { day: '2026-12-07' }),
    task('No day', { day: null }),
    task('Report', { day: '2026-12-08', deadline: '2026-12-09' }),
  ];
  const run = (from: string, to: string, p = prefs) =>
    dueAlerts({ tasks, prefs: p, plan, from: at('2026-12-08', from), to: at('2026-12-08', to) });

  it('sends a task alert once, in the minute it falls in', () => {
    expect(run('09:59', '10:00').map((a) => a.title)).toEqual(['Call the bank']);
    expect(run('10:00', '10:01')).toEqual([]);
    expect(run('09:59', '10:00')[0]!.url).toBe('/?task=Call%20the%20bank');
  });
  it('sums up the morning', () => {
    const [a] = run('07:44', '07:45');
    expect(a!.title).toBe('Today: 2 planned');
    expect(a!.body).toBe('1 task from earlier days. Day 2 of 14.');
  });
  it('warns the day before a deadline', () => {
    expect(run('08:59', '09:00').map((a) => a.title)).toEqual(['Due tomorrow: Report']);
  });
  it('nudges in the evening about tomorrow', () => {
    const [a] = run('18:59', '19:00');
    expect(a!.title).toBe('Nothing planned for tomorrow');
    expect(a!.body).toBe('1 task has no day yet. Tap to plan tomorrow.');
  });
  it('sends nothing that is switched off', () => {
    const off = { ...prefs, taskAlerts: false, morning: false, evening: false, deadlines: false };
    expect(run('00:00', '23:59', off)).toEqual([]);
  });
});

describe('dueAlerts keys', () => {
  it('sets a reminder again when an untimed task moves to the evening', () => {
    const morning = task('Water the plants', { day: '2026-12-08', reminder: 'at-time' });
    const evening = { ...morning, evening: true };
    const key = (t: typeof morning, time: string) =>
      dueAlerts({ tasks: [t], prefs, plan, from: at('2026-12-08', time === '09:00' ? '08:59' : '17:59'), to: at('2026-12-08', time) })[0]!.key;
    expect(key(morning, '09:00')).not.toBe(key(evening, '18:00'));
  });
});

describe('dueAlerts for reminders that come back', () => {
  it('says the task is still to do, and stops once it is done', () => {
    const t = task('Pay the plumber', { day: '2026-12-08', time: '10:00', reminder: 'at-time', remindAgain: '3-hours' });
    const window = { from: at('2026-12-08', '12:59'), to: at('2026-12-08', '13:00') };
    expect(dueAlerts({ tasks: [t], prefs, plan, ...window }).map((a) => a.body)).toEqual(['Still to do. Today at 10:00']);
    expect(dueAlerts({ tasks: [{ ...t, done: true }], prefs, plan, ...window })).toEqual([]);
  });
});
