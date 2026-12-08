// Dates are local calendar days written as YYYY-MM-DD, and times as HH:MM (24-hour).

export type Ymd = string;

export function toYmd(d: Date): Ymd {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromYmd(ymd: Ymd): Date {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function addDays(ymd: Ymd, days: number): Ymd {
  const d = fromYmd(ymd);
  d.setDate(d.getDate() + days);
  return toYmd(d);
}

/** Whole days from a to b (negative when b is earlier). */
export function daysBetween(a: Ymd, b: Ymd): number {
  return Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 86_400_000);
}

export function isYmd(v: unknown): v is Ymd {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  return toYmd(fromYmd(v)) === v;
}

export function isHm(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today", "Tomorrow", "Yesterday", a weekday name within the coming week, else "Mon 15 Jan". */
export function dayLabel(ymd: Ymd, today: Ymd): string {
  const diff = daysBetween(today, ymd);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const d = fromYmd(ymd);
  const short = `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  if (diff > 1 && diff < 7) return WEEKDAYS_SHORT[d.getDay()]!;
  const thisYear = fromYmd(today).getFullYear() === d.getFullYear();
  return thisYear ? short : `${short} ${d.getFullYear()}`;
}

/** The day label for use inside a sentence: "today" and "tomorrow" in lower case, "Sat" and dates as they are. */
export function dayInText(ymd: Ymd, today: Ymd): string {
  const label = dayLabel(ymd, today);
  return label === 'Today' || label === 'Tomorrow' || label === 'Yesterday' ? label.toLowerCase() : label;
}

/** "15:30" becomes "15:30"; kept 24-hour, as in the prototype. */
export function timeLabel(hm: string): string {
  return hm;
}
