import { ensureAccount } from './auth/account.js';
import { deleteExpiredSessions } from './auth/sessions.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connect, runMigrations, waitForDatabase } from './db/client.js';
import { Mail, startMail } from './mail.js';
import { startReminders } from './push.js';
import { sealStoredSecrets, useSecretKey } from './secrets.js';

const config = loadConfig();
const { db, pool } = connect(config.databaseUrl);

await waitForDatabase(pool);
await runMigrations(db);

useSecretKey(config.secretKey);
const sealed = await sealStoredSecrets(db);
if (sealed) console.log(`Locked ${sealed} stored secret${sealed === 1 ? '' : 's'} with KUDO_SECRET_KEY.`);
if (!config.secretKey) console.warn('KUDO_SECRET_KEY is not set: mail tokens and app secrets are kept unlocked in the database.');

const account = await ensureAccount(db, config.initialPassword);
if (account === 'created') console.log('Account created from KUDO_PASSWORD.');
if (account === 'missing') console.warn('No account yet. Set KUDO_PASSWORD and restart, or run the set-password script.');

await deleteExpiredSessions(db);
const cleanup = setInterval(() => void deleteExpiredSessions(db).catch(console.error), 24 * 60 * 60 * 1000);
cleanup.unref();

const reminders = startReminders(db);
const mail = new Mail(db);
const mailReader = startMail(mail);

const server = createApp(config, db, { mail }).listen(config.port, () => {
  console.log(`Lelo ${config.version} is listening on port ${config.port}`);
});

function stop() {
  reminders.stop();
  mailReader.stop();
  server.close(() => void pool.end().then(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
