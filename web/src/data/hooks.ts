import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { DEFAULTS, PLAN_ID, PREFS_ID, defaultPlan, taskDefaults, type KindData, type ListData, type PlanData, type PrefsData, type StoredRecord, type TaskData, type TemplateData, type ViewData } from '@kudo/shared';
import { db, subscribeSync, syncStatus } from './store';

export interface Kind extends KindData {
  id: string;
}
export interface List extends ListData {
  id: string;
}
export interface Task extends TaskData {
  id: string;
}
export interface View extends ViewData {
  id: string;
}
export interface Template extends TemplateData {
  id: string;
}

function flatten<T>(rows: StoredRecord[]): (T & { id: string })[] {
  return rows.map((r) => ({ ...(r.data as T), id: r.id }));
}

/** Tasks stored before a field existed get its starting value. */
function withTaskDefaults(t: Task): Task {
  return { ...taskDefaults(t.createdAt ?? 0), ...t };
}

/** Still to do: neither done nor closed. */
export const isOpen = (t: Pick<TaskData, 'done' | 'closed'>): boolean => !t.done && !t.closed;

const byOrder = (a: { order: number; name?: string }, b: { order: number; name?: string }) =>
  a.order - b.order || (a.name ?? '').localeCompare(b.name ?? '');

/** Kinds in their order. `undefined` while the device database opens. */
export function useKinds(): Kind[] | undefined {
  return useLiveQuery(async () => flatten<KindData>(await db.records.where('type').equals('kind').toArray()).filter((k) => !k.deleted).sort(byOrder));
}

export function useLists(): List[] | undefined {
  return useLiveQuery(async () =>
    flatten<ListData>(await db.records.where('type').equals('list').toArray())
      .map((l) => ({ ...DEFAULTS.list(0), ...l }))
      .filter((l) => !l.deleted)
      .sort(byOrder),
  );
}

/** Saved views in their order. */
export function useViews(): View[] | undefined {
  return useLiveQuery(async () =>
    flatten<ViewData>(await db.records.where('type').equals('view').toArray())
      .map((v) => ({ ...DEFAULTS.view(0), ...v }))
      .filter((v) => !v.deleted)
      .sort(byOrder),
  );
}

export function useTemplates(): Template[] | undefined {
  return useLiveQuery(async () =>
    flatten<TemplateData>(await db.records.where('type').equals('template').toArray())
      .map((t) => ({ ...DEFAULTS.template(0), ...t }))
      .filter((t) => !t.deleted)
      .sort(byOrder),
  );
}

/** Every task that is not deleted, done or not. */
export function useTasks(): Task[] | undefined {
  return useLiveQuery(async () =>
    flatten<TaskData>(await db.records.where('type').equals('task').toArray())
      .map(withTaskDefaults)
      .filter((t) => !t.deleted),
  );
}

/** The running plan, or this week's Monday plus 14 days when none is saved yet. */
export function usePlan(today: string): PlanData {
  const saved = useLiveQuery(async () => {
    const r = await db.records.get(PLAN_ID);
    return r && r.type === 'plan' && !(r.data as PlanData).deleted ? (r.data as PlanData) : null;
  });
  return saved ?? defaultPlan(today);
}

/** Reminder settings, shared by every device, with the starting values for any not yet saved. */
export function usePrefs(): PrefsData {
  const saved = useLiveQuery(async () => {
    const r = await db.records.get(PREFS_ID);
    return r && r.type === 'prefs' ? (r.data as Partial<PrefsData>) : null;
  });
  return { ...DEFAULTS.prefs(0), ...(saved ?? {}) };
}

/** One task by id: `undefined` while loading, `null` when it does not exist (or was deleted). */
export function useTask(id: string | null): Task | null | undefined {
  const result = useLiveQuery(async () => {
    if (!id) return { id, task: null };
    const r = await db.records.get(id);
    if (!r || r.type !== 'task' || (r.data as TaskData).deleted) return { id, task: null };
    return { id, task: withTaskDefaults({ ...(r.data as TaskData), id: r.id }) };
  }, [id]);
  // Right after the id changes, the previous answer is still around; it is not this task's answer.
  if (!result || result.id !== id) return undefined;
  return result.task;
}

let snapshot = syncStatus();
let key = '';
export function useSyncStatus() {
  return useSyncExternalStore(subscribeSync, () => {
    const now = syncStatus();
    const k = `${now.state}|${now.lastSynced}|${now.pendingCount}`;
    if (k !== key) {
      key = k;
      snapshot = now;
    }
    return snapshot;
  });
}
