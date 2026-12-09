import { describe, expect, it } from 'vitest';
import { parseQuickAdd, splitLines } from './quickAdd';

// Monday 7 December 2026.
const ctx = {
  today: '2026-12-07',
  lists: [
    { id: 'projects', name: 'Projects' },
    { id: 'groceries', name: 'Groceries' },
    { id: 'trip', name: 'Trip packing' },
  ],
  kinds: [
    { id: 'people', name: 'People' },
    { id: 'work', name: 'Work' },
    { id: 'errands', name: 'Errands' },
  ],
};
const p = (s: string) => parseQuickAdd(s, ctx);

describe('quick add: days', () => {
  it('reads weekday names as the coming one, today included', () => {
    expect(p('call bank fri')).toMatchObject({ title: 'Call bank', day: '2026-12-11' });
    expect(p('stand-up mon')).toMatchObject({ day: '2026-12-07' });
    expect(p('gym on sunday')).toMatchObject({ title: 'Gym', day: '2026-12-13' });
  });

  it('reads "next fri" as the Friday of next week', () => {
    expect(p('dentist next fri')).toMatchObject({ title: 'Dentist', day: '2026-12-18' });
    // Said on Tuesday 8 December, "next mon" is the 14th, not the 21st.
    const tue = { ...ctx, today: '2026-12-08' };
    expect(parseQuickAdd('call dad next mon', tue).day).toBe('2026-12-14');
    expect(parseQuickAdd('call dad next tue', tue).day).toBe('2026-12-15');
    expect(parseQuickAdd('call dad next sun', tue).day).toBe('2026-12-20');
  });

  it('reads spoken forms from voice entry', () => {
    expect(p('Buy eggs hashtag groceries')).toMatchObject({ title: 'Buy eggs', listId: 'groceries' });
    expect(p('Call Dad hash tag people')).toMatchObject({ title: 'Call Dad', kindId: 'people' });
    expect(p('Call the plumber tomorrow at 3 p.m.')).toMatchObject({ title: 'Call the plumber', day: '2026-12-08', time: '15:00' });
    expect(p('Pay rent by Friday.')).toMatchObject({ title: 'Pay rent', deadline: '2026-12-11' });
    expect(p('Call Dr. Banda on Friday at 9 a.m')).toMatchObject({ title: 'Call Dr. Banda', day: '2026-12-11', time: '09:00' });
  });

  it('reads today, tomorrow and "in N days"', () => {
    expect(p('water plants today').day).toBe('2026-12-07');
    expect(p('water plants tomorrow').day).toBe('2026-12-08');
    expect(p('water plants tmrw').day).toBe('2026-12-08');
    expect(p('renew licence in 3 days').day).toBe('2026-12-10');
    expect(p('renew licence in a week').day).toBe('2026-12-14');
    expect(p('renew licence in 2 weeks').day).toBe('2026-12-21');
  });

  it('reads calendar dates and rolls past dates into next year', () => {
    expect(p('pay rent 15 jan').day).toBe('2027-01-15');
    expect(p('pay rent jan 15th').day).toBe('2027-01-15');
    expect(p('party 24 december').day).toBe('2026-12-24');
    expect(p('review 3 dec').day).toBe('2027-12-03');
    expect(p('form due 20/12').deadline).toBe('2026-12-20');
  });

  it('ignores impossible dates', () => {
    expect(p('thing 31 feb')).toMatchObject({ day: null, title: 'Thing 31 feb' });
  });
});

describe('quick add: time, deadline, evening, repeat', () => {
  it('reads times in several forms', () => {
    expect(p('call bank fri 3pm')).toMatchObject({ title: 'Call bank', day: '2026-12-11', time: '15:00' });
    expect(p('meeting 9:30am').time).toBe('09:30');
    expect(p('meeting at 14:30').time).toBe('14:30');
    expect(p('lunch at noon').time).toBe('12:00');
    expect(p('pick up kids at 3').time).toBe('15:00');
    expect(p('run at 6').time).toBe('18:00');
    expect(p('gym at 9').time).toBe('09:00');
    expect(p('midnight 12am').time).toBe('00:00');
  });

  it('keeps a deadline apart from the planned day', () => {
    expect(p('pay school fees by thu')).toMatchObject({ title: 'Pay school fees', deadline: '2026-12-10', day: null });
    expect(p('draft report wed by fri')).toMatchObject({ title: 'Draft report', day: '2026-12-09', deadline: '2026-12-11' });
    expect(p('tax return due 31 jan').deadline).toBe('2027-01-31');
    // Said on a Monday, "by mon" means next Monday, while "mon" alone means today.
    expect(p('report by mon').deadline).toBe('2026-12-14');
  });

  it('reads "tonight" as this evening', () => {
    expect(p('call mum tonight')).toMatchObject({ title: 'Call mum', evening: true, day: '2026-12-07' });
  });

  it('reads repeats', () => {
    expect(p('pay rent every month')).toMatchObject({ title: 'Pay rent', repeat: 'monthly' });
    expect(p('stretch daily').repeat).toBe('daily');
    expect(p('timesheet every weekday').repeat).toBe('weekdays');
    expect(p('bins every tue')).toMatchObject({ title: 'Bins', repeat: 'weekly', day: '2026-12-08' });
  });
});

describe('quick add: lists and kinds', () => {
  it('takes a list from #name, ignoring case and spaces', () => {
    expect(p('milk #groceries')).toMatchObject({ title: 'Milk', listId: 'groceries' });
    expect(p('passport #trippacking')).toMatchObject({ listId: 'trip' });
  });

  it('takes a kind from #name and leaves unknown tags alone', () => {
    expect(p('quarterly plan #work')).toMatchObject({ kindId: 'work', kindGuessed: false });
    expect(p('fix #bug 12')).toMatchObject({ title: 'Fix #bug 12', listId: null });
  });

  it('guesses the kind from the first word and says it guessed', () => {
    expect(p('call bank fri')).toMatchObject({ kindId: 'people', kindGuessed: true });
    expect(p('Follow up Enock')).toMatchObject({ kindId: 'people' });
    expect(p('follow up on the quote')).toMatchObject({ kindId: 'people' });
    expect(p('buy bread')).toMatchObject({ kindId: 'errands' });
    expect(p('draft the budget')).toMatchObject({ kindId: 'work' });
    expect(p('think about holidays')).toMatchObject({ kindId: null, kindGuessed: false });
  });

  it('leaves a title with numbers in it alone', () => {
    expect(p('read chapter 12')).toMatchObject({ title: 'Read chapter 12', time: null, day: null });
    expect(p('book table for 4')).toMatchObject({ title: 'Book table for 4', time: null });
  });
});

describe('splitLines', () => {
  it('makes one task per pasted line and drops bullets', () => {
    expect(splitLines('- milk\n* eggs\n\n1. bread\n• tea\n[ ] jam')).toEqual(['milk', 'eggs', 'bread', 'tea', 'jam']);
  });
});

describe('quick add: the words read as parts', () => {
  it('lists each part as typed, for colouring', () => {
    const p = parseQuickAdd('pay school fees by thu 3pm every month #groceries', ctx);
    expect(p.tokens.map((t) => [t.type, t.text.trim()])).toEqual([
      ['repeat', 'every month'],
      ['deadline', 'by thu'],
      ['time', '3pm'],
      ['list', '#groceries'],
    ]);
    expect(parseQuickAdd('just a title', ctx).tokens).toEqual([]);
  });
});
