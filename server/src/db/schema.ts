import { sql } from 'drizzle-orm';
import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Lelo has one account. The table exists so the password is stored hashed, not in a settings file. */
export const users = pgTable('users', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One row per signed-in device. Only a hash of the cookie value is stored. */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('sessions_expires_at_idx').on(t.expiresAt)],
);

/**
 * Every kind, list and task, as one JSON document each. `fieldTimes` holds, per field, when it was last
 * changed on a device, so two devices changing different fields both keep their change, and for the
 * same field the later change wins. `rev` rises on every write, so a device asks only for what changed.
 */
export const records = pgTable(
  'records',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    fieldTimes: jsonb('field_times').$type<Record<string, number>>().notNull(),
    rev: bigint('rev', { mode: 'number' })
      .notNull()
      .default(sql`nextval('records_rev_seq')`),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('records_rev_idx').on(t.rev)],
);

/** Small server-held values, such as the key pair that signs push notifications. */
export const serverValues = pgTable('server_values', {
  name: text('name').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One row per device that has turned notifications on. The endpoint is the push service's address for it.
 * It belongs to the session that turned it on, so signing out, or a password change, stops the alerts too.
 */
export const pushDevices = pgTable('push_devices', {
  endpoint: text('endpoint').primaryKey(),
  sessionId: uuid('session_id')
    .notNull()
    .references(() => sessions.id, { onDelete: 'cascade' }),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
});

/** Every alert sent, by key, so none goes out twice. Old rows are cleared after a month. */
export const pushSent = pgTable(
  'push_sent',
  {
    key: text('key').primaryKey(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('push_sent_sent_at_idx').on(t.sentAt)],
);

/** Calendars Lelo reads by their private (ICS) link. The link is a secret: it never goes back to a device. */
export const calendars = pgTable('calendars', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  source: text('source').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mail accounts Lelo reads for suggestions. The refresh token is a secret: it never goes back to a
 * device. Signing out of the account in Lelo deletes the row and its messages.
 */
export const mailAccounts = pgTable('mail_accounts', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  email: text('email').notNull(),
  refreshToken: text('refresh_token').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Messages a mail rule picked out, kept for two weeks. Only sender, subject and preview are kept. */
export const mailItems = pgTable(
  'mail_items',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => mailAccounts.id, { onDelete: 'cascade' }),
    data: jsonb('data').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('mail_items_received_at_idx').on(t.receivedAt)],
);

/**
 * Keys that let Claude reach tasks, lists and the plan through the connector. Only a hash is stored,
 * as with sessions. A key is not a sign-in: it opens the connector's address and nothing else.
 */
export const accessKeys = pgTable('access_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  tokenHash: text('token_hash').notNull().unique(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});
