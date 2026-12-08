import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import type { KindData, ListData, StoredRecord, TaskData } from '@kudo/shared';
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

function flatten<T>(rows: StoredRecord[]): (T & { id: string })[] {
  return rows.map((r) => ({ ...(r.data as T), id: r.id }));
}

const byOrder = (a: { order: number; name?: string }, b: { order: number; name?: string }) =>
  a.order - b.order || (a.name ?? '').localeCompare(b.name ?? '');

/** Kinds in their order. `undefined` while the device database opens. */
export function useKinds(): Kind[] | undefined {
  return useLiveQuery(async () => flatten<KindData>(await db.records.where('type').equals('kind').toArray()).filter((k) => !k.deleted).sort(byOrder));
}

export function useLists(): List[] | undefined {
  return useLiveQuery(async () => flatten<ListData>(await db.records.where('type').equals('list').toArray()).filter((l) => !l.deleted).sort(byOrder));
}

/** Every task that is not deleted, done or not. */
export function useTasks(): Task[] | undefined {
  return useLiveQuery(async () => flatten<TaskData>(await db.records.where('type').equals('task').toArray()).filter((t) => !t.deleted));
}

/** One task by id: `undefined` while loading, `null` when it does not exist (or was deleted). */
export function useTask(id: string | null): Task | null | undefined {
  const result = useLiveQuery(async () => {
    if (!id) return { id, task: null };
    const r = await db.records.get(id);
    if (!r || r.type !== 'task' || (r.data as TaskData).deleted) return { id, task: null };
    return { id, task: { ...(r.data as TaskData), id: r.id } };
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
