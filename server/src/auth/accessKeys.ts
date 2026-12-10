import { createHash, randomBytes } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { AccessKeyInfo } from '@kudo/shared';
import type { Db } from '../db/client.js';
import { accessKeys } from '../db/schema.js';

export class BadAccessKey extends Error {}

/** So a key is recognisable if it turns up somewhere it should not be. */
const PREFIX = 'lelo_';
export const MAX_ACCESS_KEYS = 5;
const MINUTE = 60 * 1000;

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('base64url');
}

const info = (row: typeof accessKeys.$inferSelect): AccessKeyInfo => ({
  id: row.id,
  name: row.name,
  createdAt: row.createdAt.getTime(),
  lastUsedAt: row.lastUsedAt?.getTime() ?? null,
});

export async function listAccessKeys(db: Db): Promise<AccessKeyInfo[]> {
  return (await db.select().from(accessKeys).orderBy(asc(accessKeys.createdAt))).map(info);
}

/** Makes a key and returns it. This is the only time it exists in the clear. */
export async function createAccessKey(db: Db, name: unknown): Promise<{ key: string; info: AccessKeyInfo }> {
  const label = typeof name === 'string' && name.trim() ? name.trim() : 'Claude';
  if (label.length > 60) throw new BadAccessKey('Keep the name under 60 characters.');
  if ((await listAccessKeys(db)).length >= MAX_ACCESS_KEYS) throw new BadAccessKey(`At most ${MAX_ACCESS_KEYS} keys. Remove one first.`);
  const key = PREFIX + randomBytes(32).toString('base64url');
  const [row] = await db.insert(accessKeys).values({ tokenHash: hashKey(key), name: label }).returning();
  return { key, info: info(row!) };
}

export async function removeAccessKey(db: Db, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await db.delete(accessKeys).where(eq(accessKeys.id, id));
}

export async function removeAllAccessKeys(db: Db): Promise<void> {
  await db.delete(accessKeys);
}

/** Whether a key is one of ours. Notes when it was last used, at most once a minute. */
export async function checkAccessKey(db: Db, key: string, now = Date.now()): Promise<boolean> {
  if (!key.startsWith(PREFIX) || key.length > 200) return false;
  const [row] = await db.select().from(accessKeys).where(eq(accessKeys.tokenHash, hashKey(key))).limit(1);
  if (!row) return false;
  if (!row.lastUsedAt || now - row.lastUsedAt.getTime() > MINUTE) {
    await db.update(accessKeys).set({ lastUsedAt: new Date(now) }).where(eq(accessKeys.id, row.id));
  }
  return true;
}
