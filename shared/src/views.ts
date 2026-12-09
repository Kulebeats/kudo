import { addDays, type Ymd } from './dates.js';
import type { TaskData, ViewData } from './model.js';

export const VIEW_WHEN_TEXT: Record<ViewData['when'], string> = {
  any: 'Any day',
  today: 'Today and late',
  week: 'The next 7 days',
  late: 'Late or past the deadline',
  undated: 'No day yet',
};

/** Whether an open task belongs in a saved view. Done and closed tasks never do. */
export function inView(t: TaskData, v: Pick<ViewData, 'kindId' | 'listId' | 'label' | 'important' | 'when' | 'words'>, today: Ymd): boolean {
  if (t.deleted || t.done || t.closed) return false;
  if (v.kindId && t.kindId !== v.kindId) return false;
  if (v.listId && t.listId !== v.listId) return false;
  if (v.label && !t.labels.includes(v.label)) return false;
  if (v.important && !t.important) return false;
  const words = v.words.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const hay = `${t.title} ${t.notes}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  switch (v.when) {
    case 'any':
      return true;
    case 'today':
      return !t.backlog && t.day !== null && t.day <= today;
    case 'week':
      return !t.backlog && t.day !== null && t.day <= addDays(today, 6);
    case 'late':
      return (!t.backlog && t.day !== null && t.day < today) || (t.deadline !== null && t.deadline < today);
    case 'undated':
      return !t.backlog && t.day === null;
  }
}

/** Every label in use, most used first. */
export function labelsInUse(tasks: readonly Pick<TaskData, 'labels' | 'deleted'>[]): string[] {
  const n = new Map<string, number>();
  for (const t of tasks) if (!t.deleted) for (const l of t.labels) n.set(l, (n.get(l) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l]) => l);
}
