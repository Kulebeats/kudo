import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { serverValues } from '../db/schema.js';

/**
 * A mark left on a device that has signed in with the right password. The pause that a flood of
 * wrong passwords from strangers sets off doesn't apply to a device carrying it, so nobody else
 * can lock the owner out of their own devices. The mark opens nothing: the password is still needed,
 * and wrong tries from a marked device are counted against that device.
 */

const NAME = 'device_key';

/** The server's signing key for marks. Made on first use; a password change makes a new one, ending every mark. */
async function deviceKey(db: Db): Promise<Buffer> {
  const read = async () => (await db.select().from(serverValues).where(eq(serverValues.name, NAME)))[0]?.value;
  let value = await read();
  if (!value) {
    await db.insert(serverValues).values({ name: NAME, value: randomBytes(32).toString('base64url') }).onConflictDoNothing();
    value = (await read())!;
  }
  return Buffer.from(value, 'base64url');
}

const sign = (key: Buffer, id: string) => createHmac('sha256', key).update(`device:${id}`).digest('base64url');

export async function newDeviceMark(db: Db): Promise<string> {
  const id = randomBytes(16).toString('base64url');
  return `${id}.${sign(await deviceKey(db), id)}`;
}

/** The device's id when the mark is one this server made, otherwise nothing. */
export async function readDeviceMark(db: Db, mark: string | undefined): Promise<string | undefined> {
  if (!mark || mark.length > 200) return undefined;
  const dot = mark.indexOf('.');
  if (dot <= 0) return undefined;
  const id = mark.slice(0, dot);
  const given = Buffer.from(mark.slice(dot + 1));
  const expected = Buffer.from(sign(await deviceKey(db), id));
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : undefined;
}

export async function forgetDeviceMarks(db: Db): Promise<void> {
  await db.delete(serverValues).where(eq(serverValues.name, NAME));
}
