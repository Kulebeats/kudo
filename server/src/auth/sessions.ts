import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { sessions, users } from '../db/schema.js';

const DAY = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

/** Creates a session and returns the secret that goes in the cookie. Only its hash is stored. */
export async function createSession(db: Db, userId: number, userAgent: string | undefined, days: number) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + days * DAY);
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, userAgent: userAgent?.slice(0, 300), expiresAt });
  return { token, expiresAt };
}

export interface SessionUser {
  sessionId: string;
  userId: number;
  username: string;
  /** Set when the session was extended on this request, so the cookie should be sent again. */
  renewedUntil?: Date;
}

/** Looks a cookie value up. A session in use slides forward, so a device used regularly stays signed in. */
export async function findSession(db: Db, token: string, days: number): Promise<SessionUser | undefined> {
  const now = new Date();
  const [row] = await db
    .select({ sessionId: sessions.id, userId: users.id, username: users.username, lastSeenAt: sessions.lastSeenAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, now)))
    .limit(1);
  if (!row) return undefined;
  const found: SessionUser = { sessionId: row.sessionId, userId: row.userId, username: row.username };
  if (now.getTime() - row.lastSeenAt.getTime() > DAY) {
    const expiresAt = new Date(now.getTime() + days * DAY);
    await db.update(sessions).set({ lastSeenAt: now, expiresAt }).where(eq(sessions.id, row.sessionId));
    found.renewedUntil = expiresAt;
  }
  return found;
}

export async function deleteSession(db: Db, sessionId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

export async function deleteSessionsOfUser(db: Db, userId: number): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function deleteExpiredSessions(db: Db): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
