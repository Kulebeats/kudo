import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;

export interface Database {
  db: Db;
  pool: pg.Pool;
}

export function connect(databaseUrl: string): Database {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  return { db: drizzle(pool, { schema }), pool };
}

/** Brings the database up to date. Safe to run on every start. */
export async function runMigrations(db: Db): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // server/src/db (dev, tests) and server/dist (built) both sit two or one level below server/.
  const candidates = [path.resolve(here, '../../drizzle'), path.resolve(here, '../drizzle')];
  const { existsSync } = await import('node:fs');
  const folder = candidates.find((c) => existsSync(path.join(c, 'meta', '_journal.json')));
  if (!folder) throw new Error('Migration files not found');
  await migrate(db, { migrationsFolder: folder });
}

/** Waits for PostgreSQL to accept connections, for when the app and database start together. */
export async function waitForDatabase(pool: pg.Pool, tries = 30): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await pool.query('select 1');
      return;
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
