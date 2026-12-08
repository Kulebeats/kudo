import { asc, gt, inArray, sql } from 'drizzle-orm';
import {
  checkFields,
  DEFAULTS,
  isRecordId,
  isRecordType,
  MAX_OPS_PER_SYNC,
  MAX_RECORDS_PER_SYNC,
  type StoredRecord,
  type SyncOp,
  type SyncResponse,
} from '@kudo/shared';
import type { Db } from './db/client.js';
import { records } from './db/schema.js';

export class BadSync extends Error {}

/** Advisory lock key that serialises sync writes (any fixed number unique to this purpose). */
const SYNC_LOCK = 4_242_001;

/** Checks the shape of what a device sent. Throws BadSync with the reason. */
export function readSyncRequest(body: unknown): { since: number; ops: SyncOp[] } {
  const b = body as { since?: unknown; ops?: unknown } | undefined;
  const since = b?.since;
  if (typeof since !== 'number' || !Number.isInteger(since) || since < 0) throw new BadSync('since must be a whole number');
  if (!Array.isArray(b?.ops)) throw new BadSync('ops must be a list');
  if (b.ops.length > MAX_OPS_PER_SYNC) throw new BadSync(`At most ${MAX_OPS_PER_SYNC} changes at a time`);
  const ops = b.ops.map((raw: unknown, i: number): SyncOp => {
    const op = raw as Partial<SyncOp> | null;
    if (!op || typeof op !== 'object') throw new BadSync(`Change ${i} is not an object`);
    if (!isRecordId(op.id)) throw new BadSync(`Change ${i} has a bad id`);
    if (!isRecordType(op.type)) throw new BadSync(`Change ${i} has a bad type`);
    if (typeof op.at !== 'number' || !Number.isFinite(op.at) || op.at < 0) throw new BadSync(`Change ${i} has a bad time`);
    if (!op.fields || typeof op.fields !== 'object' || Array.isArray(op.fields)) throw new BadSync(`Change ${i} has no fields`);
    const problem = checkFields(op.type, op.fields);
    if (problem) throw new BadSync(`Change ${i}: ${problem}`);
    return { id: op.id, type: op.type, fields: op.fields, at: op.at };
  });
  return { since, ops };
}

/**
 * Applies changes from a device, field by field: a field takes the new value only if this change is
 * newer than the one that set it. Then returns everything that changed since the device last asked.
 */
export async function sync(db: Db, since: number, ops: SyncOp[], now = Date.now()): Promise<SyncResponse> {
  if (ops.length) {
    await db.transaction(async (tx) => {
      // One writer at a time. Revs then commit in the order they are handed out, so a device that has
      // read up to rev N can never miss a write that took a lower rev but committed later.
      await tx.execute(sql`select pg_advisory_xact_lock(${SYNC_LOCK})`);
      const ids = [...new Set(ops.map((o) => o.id))].sort();
      // Lock in a fixed order so two devices syncing at once cannot deadlock.
      const existing = await tx
        .select()
        .from(records)
        .where(inArray(records.id, ids))
        .orderBy(asc(records.id))
        .for('update');
      const byId = new Map(existing.map((r) => [r.id, r]));
      const touched = new Map<string, { type: string; data: Record<string, unknown>; fieldTimes: Record<string, number>; isNew: boolean }>();

      for (const op of ops) {
        // A device clock running ahead must not freeze a field against later edits.
        const at = Math.min(op.at, now + 60_000);
        let rec = touched.get(op.id);
        if (!rec) {
          const row = byId.get(op.id);
          rec = row
            ? { type: row.type, data: { ...row.data }, fieldTimes: { ...row.fieldTimes }, isNew: false }
            : { type: op.type, data: { ...DEFAULTS[op.type](at) } as Record<string, unknown>, fieldTimes: {}, isNew: true };
          touched.set(op.id, rec);
        }
        if (rec.type !== op.type) continue; // An id belongs to one type for good.
        for (const [key, value] of Object.entries(op.fields)) {
          // Equal times go to the change that arrived later: changes from one device arrive in the order made.
          if ((rec.fieldTimes[key] ?? -1) <= at) {
            rec.data[key] = value;
            rec.fieldTimes[key] = at;
          }
        }
      }

      for (const [id, rec] of touched) {
        if (rec.isNew) {
          await tx.insert(records).values({ id, type: rec.type, data: rec.data, fieldTimes: rec.fieldTimes });
        } else {
          await tx
            .update(records)
            .set({ data: rec.data, fieldTimes: rec.fieldTimes, rev: sql`nextval('records_rev_seq')`, updatedAt: new Date() })
            .where(sql`${records.id} = ${id}`);
        }
      }
    });
  }

  const rows = await db
    .select({ id: records.id, type: records.type, data: records.data, rev: records.rev })
    .from(records)
    .where(gt(records.rev, since))
    .orderBy(asc(records.rev))
    .limit(MAX_RECORDS_PER_SYNC + 1);
  const more = rows.length > MAX_RECORDS_PER_SYNC;
  const page = (more ? rows.slice(0, MAX_RECORDS_PER_SYNC) : rows) as unknown as StoredRecord[];
  return { records: page, rev: page.length ? page[page.length - 1]!.rev : since, more };
}
