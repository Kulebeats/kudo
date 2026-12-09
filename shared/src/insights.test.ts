import { describe, expect, it } from 'vitest';
import { planInsights, share } from './insights.js';
import { DEFAULTS, type TaskData } from './model.js';

const plan = { start: '2026-12-07', length: 14, deleted: false };
const at = (ymd: string) => new Date(`${ymd}T12:00:00`).getTime();
let n = 0;
const t = (over: Partial<TaskData>) => ({ ...DEFAULTS.task(0), id: `t${n++}`, title: 'Task', ...over });

describe('plan insights', () => {
  const tasks = [
    t({ kindId: 'work', done: true, doneAt: at('2026-12-07'), day: '2026-12-07', deadline: '2026-12-08' }),
    t({ kindId: 'work', done: true, doneAt: at('2026-12-09'), deadline: '2026-12-08' }),
    t({ kindId: 'people', done: true, doneAt: at('2026-12-01') }), // finished before the plan
    t({ kindId: 'work', day: '2026-12-08' }),
    t({ kindId: 'work', day: '2026-12-15', deadline: '2026-12-09' }),
    t({ kindId: 'people' }),
    t({ kindId: 'people', day: '2026-12-25' }), // after the plan
    t({ backlog: true }),
    t({ closed: true, closedAt: at('2026-12-08'), closeReason: 'not-needed', kindId: 'people' }),
    t({ carried: 2, day: '2026-12-12' }),
    t({ closed: true, closedAt: at('2026-12-09'), closeReason: 'could-not', backlog: true }), // closed from the backlog
  ];
  const got = planInsights(tasks, plan, '2026-12-11');

  it('counts what is in this plan', () => {
    expect(got.day).toBe(5);
    expect([got.finished.x, got.finished.y]).toEqual([2, 6]);
    expect(got.finished.compare).toBe('Day 5 of 14: 36% of the plan has gone.');
    expect([got.dated.x, got.dated.y]).toEqual([3, 4]);
    expect(got.dated.compare).toBe('1 open with no day yet.');
  });

  it('counts deadlines that were met or missed, and says when there are too few', () => {
    expect([got.onTime.x, got.onTime.y, got.onTime.tooFew]).toEqual([1, 3, false]);
    expect(got.onTime.compare).toBe('1 open task is past the deadline.');
    expect(share(got.onTime)).toBe('33%');
    expect(share({ x: 1, y: 2, tooFew: true })).toBe('Too few yet');
  });

  it('gives closed reasons, kinds and a watch-list', () => {
    expect([got.closed.x, got.closed.y]).toEqual([1, 3]);
    expect(got.closed.compare).toBe('Most often: not needed any more.');
    expect(got.byKind.find((k) => k.kindId === 'work')).toEqual({ kindId: 'work', planned: 4, done: 2, open: 2, closed: 0 });
    expect(got.watch.map((w) => w.why)).toEqual(['Deadline passed 2 days ago', 'Waiting 3 days since its day', 'Carried into 2 plans']);
    expect(got.answer).toBe('Yes. 33% is done with 36% of the plan gone.');
  });

  it('says too few when the plan is nearly empty', () => {
    expect(planInsights([t({ day: '2026-12-08' })], plan, '2026-12-11').answer).toMatch(/^Too few tasks yet/);
  });
});
