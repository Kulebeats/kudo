import { describe, expect, it } from 'vitest';
import { newWords, phraseToLines } from './dictation';

describe('voice entry: phrases to task lines', () => {
  it('keeps one phrase as one line, without the closing full stop', () => {
    expect(phraseToLines('buy milk tomorrow')).toEqual(['buy milk tomorrow']);
    expect(phraseToLines('Buy milk tomorrow.')).toEqual(['Buy milk tomorrow']);
  });

  it('splits at "next task" and "new task"', () => {
    expect(phraseToLines('buy milk tomorrow next task call the bank on friday new task pay rent')).toEqual([
      'buy milk tomorrow',
      'call the bank on friday',
      'pay rent',
    ]);
  });

  it('splits sentences the browser punctuated, but not after titles such as Dr.', () => {
    expect(phraseToLines('Buy milk tomorrow. Call Dr. Banda on Friday at 9 a.m. Pay rent by Monday.')).toEqual([
      'Buy milk tomorrow',
      'Call Dr. Banda on Friday at 9 a.m',
      'Pay rent by Monday',
    ]);
  });
});

describe('voice entry: repeated results', () => {
  it('keeps phrases that share a start as separate phrases', () => {
    expect(newWords(['Buy milk'], 'Buy milk for Mum', false)).toBe('Buy milk for Mum');
    expect(newWords(['Buy milk'], 'Buy milk', false)).toBe('Buy milk');
  });

  it('on Android, cuts only the earlier results repeated in front', () => {
    expect(newWords(['buy milk', ' call the bank'], 'buy milk call the bank  pay rent', true)).toBe('pay rent');
    expect(newWords(['buy milk', 'call the bank'], 'call mum', true)).toBe('call mum');
  });
});
