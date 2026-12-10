import { eq } from 'drizzle-orm';
import { MIN_PASSWORD_LENGTH } from '@kudo/shared';
import type { Db } from '../db/client.js';
import { users } from '../db/schema.js';
import { hashPassword } from './password.js';
import { removeAllAccessKeys } from './accessKeys.js';
import { deleteSessionsOfUser } from './sessions.js';
import { forgetDeviceMarks } from './device.js';

/** Lelo has one account. Its name is fixed; only the password is chosen. */
export const ACCOUNT_NAME = 'kudo';

export function checkPasswordRules(password: string): string | undefined {
  if (password.length < MIN_PASSWORD_LENGTH) return `The password needs at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > 200) return 'The password is too long.';
  return undefined;
}

export async function findAccount(db: Db) {
  const [row] = await db.select().from(users).where(eq(users.username, ACCOUNT_NAME)).limit(1);
  return row;
}

/** Creates the account on the first start, from KUDO_PASSWORD. Does nothing once an account exists. */
export async function ensureAccount(db: Db, initialPassword: string | undefined): Promise<'exists' | 'created' | 'missing'> {
  if (await findAccount(db)) return 'exists';
  if (!initialPassword) return 'missing';
  const problem = checkPasswordRules(initialPassword);
  if (problem) throw new Error(`KUDO_PASSWORD: ${problem}`);
  await db
    .insert(users)
    .values({ username: ACCOUNT_NAME, passwordHash: await hashPassword(initialPassword) })
    .onConflictDoNothing();
  return 'created';
}

/** Sets a new password, signs every device out and removes Claude's access keys. */
export async function setPassword(db: Db, password: string): Promise<void> {
  const problem = checkPasswordRules(password);
  if (problem) throw new Error(problem);
  const passwordHash = await hashPassword(password);
  const [row] = await db
    .insert(users)
    .values({ username: ACCOUNT_NAME, passwordHash })
    .onConflictDoUpdate({ target: users.username, set: { passwordHash, passwordChangedAt: new Date() } })
    .returning({ id: users.id });
  if (row) await deleteSessionsOfUser(db, row.id);
  await forgetDeviceMarks(db);
  await removeAllAccessKeys(db);
}
