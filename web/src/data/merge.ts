import type { StoredRecord, SyncOp } from '@kudo/shared';

/**
 * What a device shows for a record after a sync: the server's merged copy, with any changes this
 * device made since (still waiting to be sent) laid on top in the order they were made.
 */
export function rebase(server: StoredRecord, pending: readonly SyncOp[]): StoredRecord {
  const data = { ...server.data } as Record<string, unknown>;
  for (const op of pending) if (op.id === server.id) Object.assign(data, op.fields);
  return { ...server, data: data as unknown as StoredRecord['data'] };
}

/** Values the given fields had before a change, so the change can be undone. */
export function previousValues(data: Record<string, unknown>, fields: Record<string, unknown>): Record<string, unknown> {
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(fields)) before[key] = data[key];
  return before;
}
