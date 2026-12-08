import Dexie, { type Table } from 'dexie';
import type { RecordType, StoredRecord, SyncOp } from '@kudo/shared';

/** A change made on this device that the server has not confirmed yet. */
export interface OutboxOp extends SyncOp {
  seq?: number;
}

export class KudoDb extends Dexie {
  records!: Table<StoredRecord, string>;
  outbox!: Table<OutboxOp, number>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(name = 'kudo') {
    super(name);
    this.version(1).stores({
      records: 'id, type',
      outbox: '++seq, id',
      meta: 'key',
    });
  }
}

export type { RecordType };
