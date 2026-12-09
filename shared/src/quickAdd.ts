import { addDays, fromYmd, toYmd, type Ymd } from './dates.js';
import type { Repeat } from './model.js';

// Smart quick add. Reads one line such as "call bank fri 3pm" or "pay school fees by thu #projects"
// and splits it into a title and the parts Lelo understood. Every part can be changed afterwards.

export interface Named {
  id: string;
  name: string;
}

export interface QuickAddContext {
  today: Ymd;
  lists: readonly Named[];
  kinds: readonly Named[];
}

export interface Parsed {
  title: string;
  day: Ymd | null;
  time: string | null;
  deadline: Ymd | null;
  evening: boolean;
  repeat: Repeat | null;
  listId: string | null;
  kindId: string | null;
  /** "!" (or "p1") marks it important. */
  important: boolean;
  /** "@waiting" adds the label "waiting". */
  labels: string[];
  /** True when the kind came from the words, not from a #name. Lelo still shows it so it can be changed. */
  kindGuessed: boolean;
  /** The words that were read as a part, in the order they were found, for colouring them as typed. */
  tokens: QuickToken[];
}

export type QuickTokenType = 'repeat' | 'deadline' | 'evening' | 'time' | 'day' | 'list' | 'kind' | 'important' | 'label';
export interface QuickToken {
  text: string;
  type: QuickTokenType;
}

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};
const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5,
  jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11,
};
const COUNTS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

const WD = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|');
const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const COUNT = `\\d{1,3}|${Object.keys(COUNTS).join('|')}`;

// One date, in any of the forms Lelo reads. Named groups say which form matched.
const DATE =
  `(?:(?<today>today)|(?<tomorrow>tomorrow|tmrw|tmr)|(?<next>next)\\s+(?<nwd>${WD})|(?<wd>${WD})` +
  `|in\\s+(?<n>${COUNT})\\s+(?<unit>days?|weeks?)` +
  `|(?<d1>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<m1>${MON})\\.?` +
  `|(?<m2>${MON})\\.?\\s+(?<d2>\\d{1,2})(?:st|nd|rd|th)?` +
  `|(?<d3>\\d{1,2})\\/(?<m3>\\d{1,2}))`;

function dateFrom(g: Record<string, string | undefined>, today: Ymd, afterToday = false, givenYear?: number): Ymd | null {
  if (g.today) return today;
  if (g.tomorrow) return addDays(today, 1);
  const wd = g.nwd ?? g.wd;
  if (wd) {
    const target = WEEKDAYS[wd.toLowerCase()]!;
    const dow = fromYmd(today).getDay();
    // "next fri" is the Friday of next week (weeks start on Monday).
    if (g.next) return addDays(today, 7 - ((dow + 6) % 7) + ((target + 6) % 7));
    let diff = (target - dow + 7) % 7;
    // A deadline of "by mon" said on a Monday means next Monday.
    if (diff === 0 && afterToday) diff = 7;
    return addDays(today, diff);
  }
  if (g.n && g.unit) {
    const n = COUNTS[g.n.toLowerCase()] ?? Number(g.n);
    return addDays(today, g.unit.toLowerCase().startsWith('week') ? n * 7 : n);
  }
  const day = Number(g.d1 ?? g.d2 ?? g.d3);
  const month = g.m1 ?? g.m2 ? MONTHS[(g.m1 ?? g.m2)!.toLowerCase()]! : Number(g.m3) - 1;
  if (!day || month < 0 || month > 11) return null;
  const year = givenYear ?? fromYmd(today).getFullYear();
  let d = new Date(year, month, day);
  if (d.getMonth() !== month) return null; // 31 Feb and the like
  // A date already past this year means next year, unless the year was said.
  if (givenYear === undefined && toYmd(d) < today) d = new Date(year + 1, month, day);
  return toYmd(d);
}

const DUE = new RegExp(`\\b(?:due(?:\\s+(?:on|by|date))?|pay(?:able)?\\s+by|by|before|deadline|no later than)[:\\s]+(?:the\\s+|on\\s+)?(?:${DATE})(?![\\p{L}\\d])`, 'iu');

/** A date said after "due", "by" or "before" anywhere in a text, such as "payment due 15 Dec". */
export function dueDateIn(text: string, today: Ymd): Ymd | null {
  const flat = text.replace(/\s+/g, ' ');
  const m = DUE.exec(flat);
  if (!m?.groups) return null;
  // Mail often says the year ("18 December 2027", "18/12/2027"); it is kept rather than guessed.
  const named = m.groups.d1 ?? m.groups.d2 ?? m.groups.d3;
  const y = named ? /^(?:,? |\/|-)(20\d\d)(?!\d)/.exec(flat.slice(m.index + m[0].length)) : null;
  return dateFrom(m.groups, today, true, y ? Number(y[1]) : undefined);
}

function timeFrom(hour: number, minute: number, meridiem: string | undefined): string | null {
  let h = hour;
  const m = meridiem?.toLowerCase();
  if (m) {
    if (h < 1 || h > 12) return null;
    if (m.startsWith('p') && h !== 12) h += 12;
    if (m.startsWith('a') && h === 12) h = 0;
  }
  if (h > 23 || minute > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const PEOPLE_WORDS = /^(call|ring|phone|text|whatsapp|email|e-mail|message|msg|reply|ask|tell|meet|visit|thank|congratulate|invite|check in with|catch up with|follow up|chase)\b/i;
const ERRAND_WORDS = /^(buy|pick up|collect|pay|get|drop off|drop|return|post|fetch|order|book|renew|top up|withdraw|deposit|wash|clean|fix|repair|service|shop|groceries)\b/i;
const WORK_WORDS = /^(draft|write|review|finish|prepare|present|submit|plan|update|analyse|analyze|report|design|edit|read|research|send the|schedule)\b/i;

function guessKind(title: string, kinds: readonly Named[]): string | null {
  const byName = (name: string) => kinds.find((k) => k.name.toLowerCase() === name)?.id ?? null;
  if (PEOPLE_WORDS.test(title)) return byName('people');
  if (ERRAND_WORDS.test(title)) return byName('errands');
  if (WORK_WORDS.test(title)) return byName('work');
  return null;
}

const squash = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');

export function parseQuickAdd(input: string, ctx: QuickAddContext): Parsed {
  // Spoken forms from voice entry: "hashtag groceries" is "#groceries".
  let text = ` ${input.replace(/\s+/g, ' ').replace(/\bhash\s?tag\s+(?=[\p{L}\p{N}])/giu, '#')} `;
  const out: Parsed = {
    title: '',
    day: null,
    time: null,
    deadline: null,
    evening: false,
    repeat: null,
    listId: null,
    kindId: null,
    important: false,
    labels: [],
    kindGuessed: false,
    tokens: [],
  };

  /** Finds the first match, hands it over, and cuts it out of the text if the handler accepts it. */
  function take(pattern: string, type: QuickTokenType, handle: (g: Record<string, string | undefined>) => boolean): void {
    const re = new RegExp(`(?<=[\\s,(])${pattern}(?=[\\s,.;!?)]|$)`, 'i');
    const m = re.exec(text);
    if (!m) return;
    if (handle({ ...m.groups, all: m[0] })) {
      out.tokens.push({ text: m[0], type });
      text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
    }
  }

  // Repeats first, so "every mon" is not read as a plain Monday.
  take(`(?:every\\s+(?<rep>day|weekday|week|month|year)|(?<rep2>daily|weekdays|weekly|monthly|yearly|annually))`, 'repeat', (g) => {
    const word = (g.rep ?? g.rep2)!.toLowerCase();
    const map: Record<string, Repeat> = {
      day: 'daily', daily: 'daily', weekday: 'weekdays', weekdays: 'weekdays', week: 'weekly', weekly: 'weekly',
      month: 'monthly', monthly: 'monthly', year: 'yearly', yearly: 'yearly', annually: 'yearly',
    };
    out.repeat = map[word]!;
    return true;
  });
  take(`every\\s+(?<wd>${WD})`, 'repeat', (g) => {
    out.repeat = 'weekly';
    out.day = dateFrom({ wd: g.wd }, ctx.today);
    return true;
  });

  // A deadline: "by thu", "by 15 jan", "due friday".
  take(`(?:by|due|before)\\s+${DATE}`, 'deadline', (g) => {
    out.deadline = dateFrom(g, ctx.today, true);
    return out.deadline !== null;
  });

  take(`(?:tonight|this\\s+evening)`, 'evening', () => {
    out.evening = true;
    out.day ??= ctx.today;
    return true;
  });

  // Times: "3pm", "3:30 pm", "14:30", "at 9", "noon".
  take(`(?:at\\s+)?(?<h>\\d{1,2})(?:[:.](?<min>\\d{2}))?\\s*(?<mer>am|pm|a\\.m\\.?|p\\.m\\.?)`, 'time', (g) => {
    out.time = timeFrom(Number(g.h), Number(g.min ?? 0), g.mer);
    return out.time !== null;
  });
  if (!out.time)
    take(`(?:at\\s+)?(?<h>\\d{1,2})[:](?<min>\\d{2})`, 'time', (g) => {
      out.time = timeFrom(Number(g.h), Number(g.min), undefined);
      return out.time !== null;
    });
  if (!out.time)
    take(`at\\s+(?<h>\\d{1,2})`, 'time', (g) => {
      const h = Number(g.h);
      // "at 3" means the afternoon; "at 9" the morning.
      out.time = timeFrom(h >= 1 && h <= 7 ? h + 12 : h, 0, undefined);
      return out.time !== null;
    });
  if (!out.time)
    take(`(?:at\\s+)?noon`, 'time', () => {
      out.time = '12:00';
      return true;
    });

  if (!out.day)
    take(`(?:on\\s+)?${DATE}`, 'day', (g) => {
      out.day = dateFrom(g, ctx.today);
      return out.day !== null;
    });

  take(`(?:!{1,3}|p1)`, 'important', () => {
    out.important = true;
    return true;
  });

  // "@waiting" is a label. An email address has no space before its "@", so it stays in the title.
  text = text.replace(/(?<=\s)@([\p{L}\p{N}_-]{1,30})(?=[\s,.;!?]|$)/gu, (whole, raw: string) => {
    const label = raw.toLowerCase();
    if (!out.labels.includes(label) && out.labels.length < 10) out.labels.push(label);
    out.tokens.push({ text: whole, type: 'label' });
    return ' ';
  });

  // "#groceries" picks a list; "#people" picks a kind. Unknown tags stay in the title.
  text = text.replace(/(?<=\s)#([\p{L}\p{N}_-]+)(?=[\s,.;!?]|$)/gu, (whole, raw: string) => {
    const tag = squash(raw);
    const list = ctx.lists.find((l) => squash(l.name) === tag);
    if (list && !out.listId) {
      out.listId = list.id;
      out.tokens.push({ text: whole, type: 'list' });
      return ' ';
    }
    const kind = ctx.kinds.find((k) => squash(k.name) === tag);
    if (kind && !out.kindId) {
      out.kindId = kind.id;
      out.tokens.push({ text: whole, type: 'kind' });
      return ' ';
    }
    return whole;
  });

  out.title = text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .trim()
    .replace(/^[,;:\s-]+|[,;:.!\s-]+$/g, '')
    .replace(/\s+(on|at|by|due|for)$/i, '')
    .trim();

  if (!out.kindId) {
    out.kindId = guessKind(out.title, ctx.kinds);
    out.kindGuessed = out.kindId !== null;
  }
  if (out.title) out.title = out.title[0]!.toUpperCase() + out.title.slice(1);
  return out;
}

/** Pasting several lines adds one task per line. Bullets and numbering are dropped. */
export function splitLines(input: string): string[] {
  return input
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)]|\[[ x]?\])\s+/i, '').trim())
    .filter((l) => l.length > 0);
}
