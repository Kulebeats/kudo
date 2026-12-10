import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function readVersion(): string {
  if (process.env.KUDO_VERSION) return process.env.KUDO_VERSION;
  // Works from server/src (dev and tests) and from server/dist (built).
  const pkg = JSON.parse(readFileSync(path.resolve(here, '../../package.json'), 'utf8')) as { version: string };
  return pkg.version;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number, got "${raw}"`);
  return n;
}

export interface Config {
  version: string;
  port: number;
  databaseUrl: string;
  /** How many reverse proxies sit in front of the server (0 when run directly, 1 behind Caddy). */
  trustProxy: number;
  /** Where the built web app is. Empty in tests. */
  webDir: string;
  /** Password for the single account, used only when no account exists yet. */
  initialPassword: string | undefined;
  sessionDays: number;
  /** Locks the secrets kept in the database. Undefined leaves them as they are. */
  secretKey?: string;
}

export function loadConfig(): Config {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  return {
    version: readVersion(),
    port: int('PORT', 3000),
    databaseUrl,
    trustProxy: int('TRUST_PROXY', 0),
    webDir: process.env.WEB_DIR ?? path.resolve(here, '../../web/dist'),
    initialPassword: process.env.KUDO_PASSWORD || undefined,
    sessionDays: int('SESSION_DAYS', 180),
    secretKey: process.env.KUDO_SECRET_KEY || undefined,
  };
}
