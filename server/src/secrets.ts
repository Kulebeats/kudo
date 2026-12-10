import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { eq, like, or } from 'drizzle-orm';
import type { Db } from './db/client.js';
import { mailAccounts, serverValues } from './db/schema.js';

/**
 * Locks the secrets Lelo keeps in its database (mail sign-in tokens, the mail apps' client secrets,
 * the notification signing key) with a key that lives only in the server's settings (KUDO_SECRET_KEY).
 * A copy of the database, or a backup of it, is then no use for reading mail without that key.
 *
 * Without a key the values are kept as they are, as before, and the server says so when it starts.
 */

const MARK = 'enc:v1:';
let key: Buffer | null = null;

export class SecretKeyError extends Error {}

/** Sets the key, from any passphrase of 32 characters or more. Empty switches locking off (tests, first runs). */
export function useSecretKey(passphrase: string | undefined): void {
  if (!passphrase) {
    key = null;
    return;
  }
  if (passphrase.length < 32) throw new SecretKeyError('KUDO_SECRET_KEY must be at least 32 characters. Make one with: openssl rand -base64 48');
  key = createHash('sha256').update(`lelo-secrets-v1:${passphrase}`).digest();
}

export const hasSecretKey = () => key !== null;
export const isSealed = (value: string) => value.startsWith(MARK);

/** Locks a value (AES-256-GCM, a fresh nonce each time). Returns it unchanged when there is no key. */
export function seal(plain: string): string {
  if (!key) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return MARK + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Unlocks a value. One saved before there was a key is returned as it is. */
export function open(stored: string): string {
  if (!isSealed(stored)) return stored;
  if (!key) throw new SecretKeyError('This value is locked and KUDO_SECRET_KEY is not set.');
  const raw = Buffer.from(stored.slice(MARK.length), 'base64url');
  if (raw.length < 28) throw new SecretKeyError('This locked value is damaged.');
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  try {
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    throw new SecretKeyError('KUDO_SECRET_KEY is not the key these values were locked with.');
  }
}

/** The settings rows that hold secrets. */
const SECRET_VALUES = or(eq(serverValues.name, 'vapid'), like(serverValues.name, 'mail.app.%'));

/**
 * On start: locks everything saved before the key was set, and checks the key opens what is already
 * locked, so a wrong key stops the server at once rather than quietly breaking mail and reminders.
 * Returns how many values it locked.
 */
export async function sealStoredSecrets(db: Db): Promise<number> {
  const values = await db.select().from(serverValues).where(SECRET_VALUES);
  const accounts = await db.select({ id: mailAccounts.id, refreshToken: mailAccounts.refreshToken }).from(mailAccounts);
  for (const v of values) open(v.value);
  for (const a of accounts) open(a.refreshToken);
  if (!key) return 0;
  let sealed = 0;
  for (const v of values) {
    if (isSealed(v.value)) continue;
    await db.update(serverValues).set({ value: seal(v.value) }).where(eq(serverValues.name, v.name));
    sealed++;
  }
  for (const a of accounts) {
    if (isSealed(a.refreshToken)) continue;
    await db.update(mailAccounts).set({ refreshToken: seal(a.refreshToken) }).where(eq(mailAccounts.id, a.id));
    sealed++;
  }
  return sealed;
}
