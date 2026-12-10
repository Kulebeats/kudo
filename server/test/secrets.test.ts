import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { connect, runMigrations, type Database } from '../src/db/client.js';
import { mailAccounts, serverValues } from '../src/db/schema.js';
import { fetchPublicText, isPublicAddress, NotPublic } from '../src/publicFetch.js';
import { pushKeys } from '../src/push.js';
import { isSealed, open, seal, sealStoredSecrets, SecretKeyError, useSecretKey } from '../src/secrets.js';

// Invented test values. Nothing here is a real credential.
const KEY = 'an invented key for tests, long enough to pass';
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_test';

afterEach(() => useSecretKey(undefined));

describe('locking stored secrets', () => {
  it('locks and unlocks with the key, differently each time', () => {
    useSecretKey(KEY);
    const a = seal('a refresh token');
    expect(isSealed(a)).toBe(true);
    expect(a).not.toContain('refresh');
    expect(seal('a refresh token')).not.toBe(a);
    expect(open(a)).toBe('a refresh token');
  });

  it('leaves values alone without a key, and still reads ones saved before', () => {
    expect(seal('plain')).toBe('plain');
    useSecretKey(KEY);
    expect(open('saved before the key')).toBe('saved before the key');
  });

  it('refuses a short key, a wrong key and a changed value', () => {
    expect(() => useSecretKey('too short')).toThrow(SecretKeyError);
    useSecretKey(KEY);
    const locked = seal('secret');
    expect(() => open(`${locked.slice(0, -2)}AA`)).toThrow(SecretKeyError);
    useSecretKey(`${KEY} but another`);
    expect(() => open(locked)).toThrow(/not the key/);
    useSecretKey(undefined);
    expect(() => open(locked)).toThrow(/not set/);
  });
});

describe('secrets in the database', () => {
  let database: Database;
  beforeAll(async () => {
    database = connect(DATABASE_URL);
    await runMigrations(database.db);
  });
  beforeEach(async () => {
    await database.db.execute(sql`truncate table mail_accounts cascade`);
    await database.db.execute(sql`delete from server_values where name like 'mail.%' or name = 'vapid'`);
  });
  afterAll(async () => {
    await database.db.execute(sql`truncate table mail_accounts cascade`);
    await database.db.execute(sql`delete from server_values where name like 'mail.%' or name = 'vapid'`);
    await database.pool.end();
  });

  it('locks what was saved before the key was set, once, and keeps it readable', async () => {
    const { db } = database;
    const keys = await pushKeys(db);
    await db.insert(serverValues).values({ name: 'mail.app.google', value: JSON.stringify({ clientId: 'id', clientSecret: 'app-secret', audience: 'personal' }) });
    await db.insert(mailAccounts).values({ id: 'a1', provider: 'google', email: 'me@example.com', refreshToken: 'refresh-1' });
    expect(await sealStoredSecrets(db)).toBe(0);

    useSecretKey(KEY);
    expect(await sealStoredSecrets(db)).toBe(3);
    expect(await sealStoredSecrets(db)).toBe(0);
    const raw = await db.execute<{ dump: string }>(sql`select (select string_agg(value, ' ') from server_values) || ' ' || (select string_agg(refresh_token, ' ') from mail_accounts) as dump`);
    expect(raw.rows[0]!.dump).not.toMatch(/app-secret|refresh-1/);
    expect(raw.rows[0]!.dump).not.toContain(keys.privateKey);
    expect(await pushKeys(db)).toEqual(keys);
    const [account] = await db.select().from(mailAccounts);
    expect(open(account!.refreshToken)).toBe('refresh-1');
  });

  it('stops at once when the key is not the one the values were locked with', async () => {
    const { db } = database;
    useSecretKey(KEY);
    await db.insert(mailAccounts).values({ id: 'a1', provider: 'google', email: 'me@example.com', refreshToken: seal('refresh-1') });
    useSecretKey(`${KEY} but another`);
    await expect(sealStoredSecrets(db)).rejects.toThrow(SecretKeyError);
    useSecretKey(undefined);
    await expect(sealStoredSecrets(db)).rejects.toThrow(SecretKeyError);
  });
});

describe('reading only public links', () => {
  it('tells public addresses from private ones', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.17.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'not an address']) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    for (const a of ['8.8.8.8', '77.216.232.209', '2606:4700::1111', '::ffff:8.8.8.8']) expect(isPublicAddress(a), a).toBe(true);
  });

  it('refuses links to this machine and its network before connecting', async () => {
    const opts = { timeoutMs: 2000, maxBytes: 1000 };
    await expect(fetchPublicText('https://127.0.0.1:1/cal.ics', opts)).rejects.toBeInstanceOf(NotPublic);
    await expect(fetchPublicText('https://[::1]:1/cal.ics', opts)).rejects.toBeInstanceOf(NotPublic);
    await expect(fetchPublicText('https://169.254.169.254/latest/meta-data', opts)).rejects.toBeInstanceOf(NotPublic);
    await expect(fetchPublicText('https://localhost:1/cal.ics', opts)).rejects.toBeInstanceOf(NotPublic);
    await expect(fetchPublicText('http://example.com/cal.ics', opts)).rejects.toBeInstanceOf(NotPublic);
  });
});
