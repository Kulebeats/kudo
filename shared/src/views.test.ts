import { describe, expect, it } from 'vitest';
import { DEFAULTS, checkFields, type TaskData } from './model.js';
import { parseQuickAdd } from './quickAdd.js';
import { inView, labelsInUse } from './views.js';

const today = '2026-12-09';
const task = (over: Partial<TaskData>): TaskData => ({ ...DEFAULTS.task(0), title: 'Something', ...over });
const view = { ...DEFAULTS.view(0), name: 'V' };

describe('saved views', () => {
  it('matches open tasks by kind, label, importance, words and when', () => {
    expect(inView(task({ labels: ['waiting'] }), { ...view, label: 'waiting' }, today)).toBe(true);
    expect(inView(task({ labels: [] }), { ...view, label: 'waiting' }, today)).toBe(false);
    expect(inView(task({ important: true, day: today }), { ...view, important: true, when: 'today' }, today)).toBe(true);
    expect(inView(task({ day: '2026-12-15' }), { ...view, when: 'week' }, today)).toBe(true);
    expect(inView(task({ day: '2026-12-16' }), { ...view, when: 'week' }, today)).toBe(false);
    expect(inView(task({ deadline: '2026-12-01' }), { ...view, when: 'late' }, today)).toBe(true);
    expect(inView(task({ title: 'Call the plumber' }), { ...view, words: 'plumber' }, today)).toBe(true);
    expect(inView(task({ done: true }), view, today)).toBe(false);
  });

  it('lists labels by use and checks their spelling', () => {
    expect(labelsInUse([task({ labels: ['home', 'waiting'] }), task({ labels: ['waiting'] })])).toEqual(['waiting', 'home']);
    expect(checkFields('task', { labels: ['waiting', 'über_1'] })).toBeUndefined();
    expect(checkFields('task', { labels: ['has space'] })).toBeDefined();
    expect(checkFields('list', { sections: [{ id: 's1', name: 'Dairy' }] })).toBeUndefined();
    expect(checkFields('view', { when: 'someday' })).toBeDefined();
  });

  it('reads "!" and "@label" in quick add, and leaves email addresses alone', () => {
    const ctx = { today, lists: [], kinds: [] };
    const p = parseQuickAdd('chase the quote @waiting ! email bob@shop.example', ctx);
    expect(p.important).toBe(true);
    expect(p.labels).toEqual(['waiting']);
    expect(p.title).toBe('Chase the quote email bob@shop.example');
    expect(parseQuickAdd('Wow!', ctx).important).toBe(false);
  });
});
