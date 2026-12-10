import { isHm, isYmd } from './dates.js';

// Everything Lelo stores is a record: a kind, a list or a task. Each field syncs on its own,
// and the latest change to a field wins. Deleting sets `deleted`, so the deletion syncs too.

export type RecordType = 'kind' | 'list' | 'task' | 'plan' | 'prefs' | 'view' | 'template';

/** Colours a kind can take. Each is a CSS token with a light and a dark value. */
export const KIND_COLOURS = ['people', 'work', 'errands', 'slate', 'teal', 'gold'] as const;
export type KindColour = (typeof KIND_COLOURS)[number];

export interface KindData {
  name: string;
  colour: KindColour;
  order: number;
  deleted: boolean;
}

/** A named part of a list, such as "Dairy" in Groceries. */
export interface Section {
  id: string;
  name: string;
}

export interface ListData {
  name: string;
  order: number;
  /** In their order. A task in the list names one by id, or none. */
  sections: Section[];
  deleted: boolean;
}

/** When a saved view's tasks are planned. */
export const VIEW_WHEN = ['any', 'today', 'week', 'late', 'undated'] as const;
export type ViewWhen = (typeof VIEW_WHEN)[number];

/** A saved view: a named filter over the open tasks, kept in the sidebar. Empty parts match everything. */
export interface ViewData {
  name: string;
  kindId: string | null;
  listId: string | null;
  label: string | null;
  important: boolean;
  when: ViewWhen;
  /** Words the title or notes must contain. */
  words: string;
  order: number;
  deleted: boolean;
}

/** A template: lines that become one task with steps, or one task each, in a list or the plan. */
export interface TemplateData {
  name: string;
  items: string;
  asSteps: boolean;
  kindId: string | null;
  listId: string | null;
  order: number;
  deleted: boolean;
}

/** The running plan: a stretch of days, 14 by default. One record, id "plan". */
export interface PlanData {
  start: string;
  length: number;
  deleted: boolean;
}
export const PLAN_ID = 'plan';
export const PLAN_LENGTHS = [7, 14, 21, 28] as const;

/** Settings that the server needs too (it sends the reminders). One record, id "prefs". */
export interface PrefsData {
  /** The IANA time zone reminders are reckoned in, taken from the device, e.g. "Africa/Lusaka". */
  timeZone: string;
  /** Alerts for tasks that have a reminder set. */
  taskAlerts: boolean;
  /** What is on today, what is late and where the plan stands, every morning. */
  morning: boolean;
  morningAt: string;
  /** A nudge to look at tomorrow, every evening. */
  evening: boolean;
  eveningAt: string;
  /** A warning the day before a task's deadline. */
  deadlines: boolean;
  /** The starting steps of a packing list, one item per line. */
  packingList: string;
  /** Trips already offered a packing list (added or turned down), as "event id@start day". */
  tripsHandled: string[];
  /** Suggestions turned down, by key. */
  dismissed: string[];
  /** Suggestion rules switched off. */
  muted: string[];
  /** Tasks to finish a day, shown quietly beside the plan's progress. 0 is off. */
  dailyGoal: number;
  deleted: boolean;
}

/** The packing list new devices start with; it is edited in Settings. */
export const PACKING_LIST = [
  'Passport and visa',
  'Tickets and itinerary',
  'Wallet, cards and some cash',
  'Phone, charger and travel adapter',
  'Laptop and charger',
  'Clothes for each day',
  'Belt',
  'Socks',
  'Boxers',
  'Watches',
  'Toiletries',
  'Deodorant',
  'Toothpaste',
  'Perfumes',
  'Copies of documents',
].join('\n');
export const PREFS_ID = 'prefs';

export interface Step {
  id: string;
  title: string;
  done: boolean;
}

export const REPEATS = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const;
export type Repeat = (typeof REPEATS)[number];

export const REMINDERS = ['none', 'at-time', '10-min', '30-min', '1-hour', '2-hours', 'day-before', '2-days-before'] as const;
export type Reminder = (typeof REMINDERS)[number];
/** Up to this many reminders besides the first. */
export const MAX_MORE_REMINDERS = 3;

/** How often a reminder comes back while the task is still open, until 22:00 that day. */
export const REMIND_AGAIN = ['30-min', '1-hour', '3-hours'] as const;
export type RemindAgain = (typeof REMIND_AGAIN)[number];

/** Why a task was closed without being done. */
export const CLOSE_REASONS = ['not-needed', 'someone-else', 'could-not', 'other'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];
export const CLOSE_REASON_TEXT: Record<CloseReason, string> = {
  'not-needed': 'Not needed any more',
  'someone-else': 'Someone else did it',
  'could-not': 'Couldn’t do it',
  other: 'Other reason',
};

export interface TaskData {
  title: string;
  kindId: string | null;
  listId: string | null;
  /** The day Kule plans to do it. */
  day: string | null;
  time: string | null;
  /** The day it must be done by. Separate from the planned day. */
  deadline: string | null;
  evening: boolean;
  repeat: Repeat | null;
  reminder: Reminder;
  /** Reminders besides the first, such as a day before as well as at the time. */
  moreReminders: Reminder[];
  /** The reminder comes back this often until the task is done, up to 22:00 that day. */
  remindAgain: RemindAgain | null;
  /** Marked as mattering most. Sorts first in its group. */
  important: boolean;
  /** Free tags across kinds and lists, without the "@". */
  labels: string[];
  /** The section of its list, if the list has sections. */
  sectionId: string | null;
  notes: string;
  steps: Step[];
  done: boolean;
  doneAt: number | null;
  /** Closed without being done, with a reason. A closed task leaves the plan but is kept. */
  closed: boolean;
  closedAt: number | null;
  closeReason: CloseReason | null;
  closeNote: string;
  /** How many wrap-ups carried it into the next plan. After two, the wrap-up suggests the backlog. */
  carried: number;
  /** For a repeating task that is done: the copy made for its next day. */
  nextId: string | null;
  backlog: boolean;
  order: number;
  createdAt: number;
  deleted: boolean;
}

export interface DataOf {
  kind: KindData;
  list: ListData;
  task: TaskData;
  plan: PlanData;
  prefs: PrefsData;
  view: ViewData;
  template: TemplateData;
}

export type AnyData = KindData | ListData | TaskData | PlanData | PrefsData | ViewData | TemplateData;

export interface StoredRecord<T extends RecordType = RecordType> {
  id: string;
  type: T;
  data: DataOf[T];
  /** Server sequence number of the last change. 0 when not yet on the server. */
  rev: number;
}

export function taskDefaults(now: number): TaskData {
  return {
    title: '',
    kindId: null,
    listId: null,
    day: null,
    time: null,
    deadline: null,
    evening: false,
    repeat: null,
    reminder: 'none',
    moreReminders: [],
    remindAgain: null,
    important: false,
    labels: [],
    sectionId: null,
    notes: '',
    steps: [],
    done: false,
    doneAt: null,
    closed: false,
    closedAt: null,
    closeReason: null,
    closeNote: '',
    carried: 0,
    nextId: null,
    backlog: false,
    order: now,
    createdAt: now,
    deleted: false,
  };
}

export const DEFAULTS: { [T in RecordType]: (now: number) => DataOf[T] } = {
  kind: () => ({ name: '', colour: 'slate', order: 0, deleted: false }),
  list: () => ({ name: '', order: 0, sections: [], deleted: false }),
  view: () => ({ name: '', kindId: null, listId: null, label: null, important: false, when: 'any', words: '', order: 0, deleted: false }),
  template: () => ({ name: '', items: '', asSteps: true, kindId: null, listId: null, order: 0, deleted: false }),
  task: taskDefaults,
  plan: () => ({ start: '2026-01-05', length: 14, deleted: false }),
  prefs: () => ({
    timeZone: 'Africa/Lusaka',
    taskAlerts: true,
    morning: true,
    morningAt: '07:45',
    evening: true,
    eveningAt: '19:00',
    deadlines: true,
    packingList: PACKING_LIST,
    tripsHandled: [],
    dismissed: [],
    muted: [],
    dailyGoal: 0,
    deleted: false,
  }),
};

const text = (max: number) => (v: unknown) => typeof v === 'string' && v.length <= max;
const nonEmpty = (max: number) => (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const bool = (v: unknown) => typeof v === 'boolean';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const nullable = (f: (v: unknown) => boolean) => (v: unknown) => v === null || f(v);
const id = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
/** A time zone name the runtime knows, such as "Africa/Lusaka". */
function isTimeZone(v: unknown): boolean {
  if (typeof v !== 'string' || v.length === 0 || v.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(v)) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}
const oneOf = (list: readonly string[]) => (v: unknown) => typeof v === 'string' && list.includes(v);

const keys = (max: number) => (v: unknown) => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 300);
/** Kept here as well as in suggest.ts, so the model has no import from it. */
const SUGGEST_RULE_IDS = ['deadline', 'trip', 'prep', 'stale', 'repeat', 'bill', 'delivery', 'school', 'travel'] as const;

/** A label: letters, digits, "-" and "_", up to 30. */
export const LABEL = /^[\p{L}\p{N}_-]{1,30}$/u;
const isLabels = (v: unknown) => Array.isArray(v) && v.length <= 10 && v.every((x) => typeof x === 'string' && LABEL.test(x));

function isSections(v: unknown): boolean {
  if (!Array.isArray(v) || v.length > 30) return false;
  return v.every((s) => s !== null && typeof s === 'object' && id((s as Section).id) && nonEmpty(60)((s as Section).name) && Object.keys(s).length === 2);
}

function isSteps(v: unknown): boolean {
  if (!Array.isArray(v) || v.length > 100) return false;
  return v.every(
    (s) =>
      s !== null &&
      typeof s === 'object' &&
      id((s as Step).id) &&
      text(500)((s as Step).title) &&
      bool((s as Step).done) &&
      Object.keys(s).length === 3,
  );
}

const FIELDS: { [T in RecordType]: { [K in keyof DataOf[T]]: (v: unknown) => boolean } } = {
  kind: { name: nonEmpty(60), colour: oneOf(KIND_COLOURS), order: num, deleted: bool },
  list: { name: nonEmpty(60), order: num, sections: isSections, deleted: bool },
  view: {
    name: nonEmpty(60),
    kindId: nullable(id),
    listId: nullable(id),
    label: nullable((v: unknown) => typeof v === 'string' && LABEL.test(v)),
    important: bool,
    when: oneOf(VIEW_WHEN),
    words: text(100),
    order: num,
    deleted: bool,
  },
  template: { name: nonEmpty(60), items: text(4000), asSteps: bool, kindId: nullable(id), listId: nullable(id), order: num, deleted: bool },
  plan: { start: isYmd, length: (v: unknown) => PLAN_LENGTHS.includes(v as 7), deleted: bool },
  prefs: {
    timeZone: isTimeZone,
    taskAlerts: bool,
    morning: bool,
    morningAt: isHm,
    evening: bool,
    eveningAt: isHm,
    deadlines: bool,
    packingList: text(2000),
    tripsHandled: keys(200),
    dismissed: keys(500),
    muted: (v: unknown) => Array.isArray(v) && v.length <= 10 && v.every((x) => typeof x === 'string' && (SUGGEST_RULE_IDS as readonly string[]).includes(x)),
    dailyGoal: (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 50,
    deleted: bool,
  },
  task: {
    title: nonEmpty(500),
    kindId: nullable(id),
    listId: nullable(id),
    day: nullable(isYmd),
    time: nullable(isHm),
    deadline: nullable(isYmd),
    evening: bool,
    repeat: nullable(oneOf(REPEATS)),
    reminder: oneOf(REMINDERS),
    moreReminders: (v: unknown) =>
      Array.isArray(v) && v.length <= MAX_MORE_REMINDERS && new Set(v).size === v.length && v.every((x) => x !== 'none' && oneOf(REMINDERS)(x)),
    remindAgain: nullable(oneOf(REMIND_AGAIN)),
    important: bool,
    labels: isLabels,
    sectionId: nullable(id),
    notes: text(20_000),
    steps: isSteps,
    done: bool,
    doneAt: nullable(num),
    closed: bool,
    closedAt: nullable(num),
    closeReason: nullable(oneOf(CLOSE_REASONS)),
    closeNote: text(500),
    carried: (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1000,
    nextId: nullable(id),
    backlog: bool,
    order: num,
    createdAt: num,
    deleted: bool,
  },
};

export function isRecordType(v: unknown): v is RecordType {
  return v === 'kind' || v === 'list' || v === 'task' || v === 'plan' || v === 'prefs' || v === 'view' || v === 'template';
}

export function isRecordId(v: unknown): v is string {
  return id(v);
}

/** Says why a set of field changes is not allowed, or nothing when it is. */
export function checkFields(type: RecordType, fields: Record<string, unknown>): string | undefined {
  const rules = FIELDS[type] as Record<string, (v: unknown) => boolean>;
  const keys = Object.keys(fields);
  if (keys.length === 0) return 'No fields';
  for (const key of keys) {
    // Own rules only: names every object has, such as "constructor", are not fields.
    const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
    if (!rule) return `Unknown field ${type}.${key}`;
    if (!rule(fields[key])) return `Bad value for ${type}.${key}`;
  }
  return undefined;
}

// ---- Sync ----

/** One change made on a device: some fields of one record, at one moment (milliseconds). */
export interface SyncOp {
  id: string;
  type: RecordType;
  fields: Record<string, unknown>;
  at: number;
}

export interface SyncRequest {
  /** The highest rev this device has seen. */
  since: number;
  ops: SyncOp[];
}

export interface SyncResponse {
  records: StoredRecord[];
  /** The rev to send as `since` next time. */
  rev: number;
  /** More changes are waiting; ask again straight away. */
  more: boolean;
}

export const MAX_OPS_PER_SYNC = 500;
export const MAX_RECORDS_PER_SYNC = 1000;

// ---- Steps ----

export function stepProgress(steps: readonly Step[]): { done: number; total: number; percent: number } {
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, percent: steps.length ? Math.round((done / steps.length) * 100) : 0 };
}

/** Fields after a change to the steps. Ticking the last open step finishes the task; reopening one reopens it. */
export function stepFields(task: Pick<TaskData, 'done'>, steps: Step[], now = Date.now()): Partial<TaskData> {
  const { done, total } = stepProgress(steps);
  const fields: Partial<TaskData> = { steps };
  if (total > 0 && done === total && !task.done) Object.assign(fields, { done: true, doneAt: now });
  if (task.done && total > 0 && done < total) Object.assign(fields, { done: false, doneAt: null });
  return fields;
}

/** The fields a repeating task's next copy keeps: what it is, not how far it got. Steps need fresh ids. */
export function repeatCopy(t: TaskData, newId: () => string): Partial<TaskData> & { title: string } {
  return {
    title: t.title,
    kindId: t.kindId,
    listId: t.listId,
    time: t.time,
    evening: t.evening,
    repeat: t.repeat,
    reminder: t.reminder,
    moreReminders: t.moreReminders,
    remindAgain: t.remindAgain,
    important: t.important,
    labels: t.labels,
    sectionId: t.sectionId,
    notes: t.notes,
    steps: t.steps.map((s) => ({ ...s, id: newId(), done: false })),
  };
}

/** The label on a task that Claude added through the connector, so it is easy to find. */
export const CLAUDE_LABEL = 'claude';

/** An access key for Claude, as Settings shows it. The key itself is shown once, when it is made. */
export interface AccessKeyInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}
export interface AccessKeysResponse {
  keys: AccessKeyInfo[];
  /** The address to give Claude. */
  url: string;
}
export interface NewAccessKey extends AccessKeysResponse {
  key: string;
}
