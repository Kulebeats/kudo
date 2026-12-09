// Sets or changes the Lelo password and signs every device out.
// The password is read from standard input so it never appears in the process list or shell history.
import { createInterface } from 'node:readline/promises';
import { setPassword } from '../auth/account.js';
import { loadConfig } from '../config.js';
import { connect, runMigrations } from '../db/client.js';

const config = loadConfig();
const { db, pool } = connect(config.databaseUrl);
try {
  await runMigrations(db);
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: false });
  process.stderr.write('New password: ');
  const password = (await rl.question('')).trim();
  rl.close();
  await setPassword(db, password);
  console.log('Password set. Every device has been signed out.');
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
