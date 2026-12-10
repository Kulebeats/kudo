import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, asc, eq, gte, inArray, lt } from 'drizzle-orm';
import {
  classifyMail,
  localMoment,
  MAIL_DAYS,
  MAIL_PROVIDERS,
  MAIL_RULES_VERSION,
  type MailAccountInfo,
  type MailAppInfo,
  type MailItem,
  type MailProvider,
  type MailStatus,
  type MicrosoftAudience,
} from '@kudo/shared';
import type { Db } from './db/client.js';
import { mailAccounts, mailItems, serverValues } from './db/schema.js';
import { ownerTimeZone } from './calendar.js';
import { open, seal } from './secrets.js';

/**
 * Reading mail for suggestions, through Microsoft Graph and the Gmail API, with the person's own
 * app registration (Microsoft) and OAuth client (Google). Their IDs and secrets are pasted in
 * Connections and kept here with each account's refresh token; none of them goes back to a device.
 * Only messages a rule picks out are kept, and only their sender, subject and preview.
 */

/** The network, swappable in tests so they never reach Microsoft or Google. */
export type MailFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ status: number; json(): Promise<unknown> }>;
const realFetch: MailFetch = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });

export class BadMail extends Error {}

interface AppConfig {
  clientId: string;
  clientSecret: string;
  audience: MicrosoftAudience;
}

const APP = (p: MailProvider) => `mail.app.${p}`;
/** The rules version the kept messages were picked with. */
const RULES = 'mail.rules';
const DAY_MS = 86_400_000;
const EVERY_MS = 15 * 60_000;
const MAX_MESSAGES = 50;
/** Pages of MAX_MESSAGES read at most per check: two weeks of a busy inbox on the first read. */
const MAX_PAGES = 10;

export function isProvider(v: unknown): v is MailProvider {
  return typeof v === 'string' && (MAIL_PROVIDERS as readonly string[]).includes(v);
}

const TENANT: Record<MicrosoftAudience, string> = {
  personal: 'consumers',
  work: 'organizations',
  both: 'common',
};
const msBase = (a: MicrosoftAudience) => `https://login.microsoftonline.com/${TENANT[a]}/oauth2/v2.0`;
const MS_SCOPE = 'offline_access User.Read Mail.Read';
const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

interface Pending {
  provider: MailProvider;
  verifier: string;
  redirectUri: string;
  sessionId: string;
  expires: number;
}

/** What went wrong, in words for Connections. Never includes a token or secret. */
function said(body: unknown, fallback: string): string {
  const b = body as { error_description?: unknown; error?: unknown } | null;
  const text =
    typeof b?.error_description === 'string'
      ? b.error_description
      : typeof b?.error === 'string'
        ? b.error
        : typeof (b?.error as { message?: unknown })?.message === 'string'
          ? (b!.error as { message: string }).message
          : '';
  return text ? `${fallback} (${text.split(/\r?\n/)[0]!.slice(0, 200)})` : fallback;
}

export class Mail {
  private pending = new Map<string, Pending>();
  /** Gmail messages already looked at, per account, so each is fetched once. */
  private seen = new Map<string, Set<string>>();
  /** When each account was last tried, read or not, so a failing one is retried every 15 minutes, not every minute. */
  private tried = new Map<string, number>();
  private running: Promise<void> | null = null;

  constructor(
    private db: Db,
    private http: MailFetch = realFetch,
    private now: () => number = Date.now,
  ) {}

  // ---- App registrations ----

  private async app(provider: MailProvider): Promise<AppConfig | null> {
    const rows = await this.db
      .select()
      .from(serverValues)
      .where(eq(serverValues.name, APP(provider)));
    if (!rows[0]) return null;
    try {
      return JSON.parse(open(rows[0].value)) as AppConfig;
    } catch {
      return null;
    }
  }

  async status(origin: string): Promise<MailStatus> {
    const apps: MailAppInfo[] = [];
    for (const provider of MAIL_PROVIDERS) {
      const a = await this.app(provider);
      apps.push({
        provider,
        configured: a !== null,
        clientId: a?.clientId ?? null,
        audience: provider === 'microsoft' ? (a?.audience ?? 'personal') : null,
        redirectUri: `${origin}/api/mail/${provider}/callback`,
      });
    }
    const rows = await this.db.select().from(mailAccounts).orderBy(asc(mailAccounts.createdAt));
    const accounts: MailAccountInfo[] = rows.map((r) => ({
      id: r.id,
      provider: r.provider as MailProvider,
      email: r.email,
      enabled: r.enabled,
      checkedAt: r.checkedAt ? r.checkedAt.getTime() : null,
      error: r.error,
    }));
    return { apps, accounts };
  }

  async saveApp(provider: MailProvider, body: { clientId?: unknown; clientSecret?: unknown; audience?: unknown }): Promise<void> {
    const before = await this.app(provider);
    const clientId = typeof body.clientId === 'string' ? body.clientId.trim() : '';
    const secretIn = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : '';
    if (!clientId || clientId.length > 300 || /\s/.test(clientId)) throw new BadMail('Paste the client ID.');
    // Leaving the secret empty keeps the one saved before.
    const clientSecret = secretIn || (before?.clientId === clientId ? before.clientSecret : '');
    if (!clientSecret || clientSecret.length > 500 || /\s/.test(clientSecret)) throw new BadMail('Paste the client secret (its value, not its ID).');
    const audience: MicrosoftAudience = body.audience === 'work' || body.audience === 'both' ? body.audience : 'personal';
    const value = seal(
      JSON.stringify({
        clientId,
        clientSecret,
        audience,
      } satisfies AppConfig),
    );
    await this.db
      .insert(serverValues)
      .values({ name: APP(provider), value })
      .onConflictDoUpdate({
        target: serverValues.name,
        set: { value, updatedAt: new Date() },
      });
  }

  /** Forgets the app and signs out of every account that used it. */
  async removeApp(provider: MailProvider): Promise<void> {
    await this.db.delete(mailAccounts).where(eq(mailAccounts.provider, provider));
    await this.db.delete(serverValues).where(eq(serverValues.name, APP(provider)));
  }

  // ---- Signing in ----

  /** The address to send the browser to, to sign in with Microsoft or Google. */
  async start(provider: MailProvider, redirectUri: string, sessionId: string): Promise<string> {
    const app = await this.app(provider);
    if (!app) throw new BadMail('Add the app’s client ID and secret first.');
    const t = this.now();
    for (const [k, p] of this.pending) if (p.expires < t) this.pending.delete(k);
    const state = randomBytes(24).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    this.pending.set(state, {
      provider,
      verifier,
      redirectUri,
      sessionId,
      expires: t + 10 * 60_000,
    });
    const common = {
      client_id: app.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    };
    if (provider === 'microsoft') {
      return `${msBase(app.audience)}/authorize?${form({ ...common, scope: MS_SCOPE, response_mode: 'query', prompt: 'select_account' })}`;
    }
    return `https://accounts.google.com/o/oauth2/v2/auth?${form({ ...common, scope: GOOGLE_SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' })}`;
  }

  /** Finishes a sign-in: swaps the code for tokens and saves the account. Returns its address. */
  async finish(
    provider: MailProvider,
    query: {
      code?: unknown;
      state?: unknown;
      error?: unknown;
      error_description?: unknown;
    },
    sessionId: string,
  ): Promise<string> {
    const state = typeof query.state === 'string' ? query.state : '';
    const p = this.pending.get(state);
    this.pending.delete(state);
    if (!p || p.provider !== provider || p.sessionId !== sessionId || p.expires < this.now()) throw new BadMail('That sign-in had expired. Try again.');
    if (typeof query.error === 'string') {
      throw new BadMail(query.error === 'access_denied' ? 'The sign-in was cancelled.' : said(query, 'The sign-in didn’t work'));
    }
    if (typeof query.code !== 'string' || !query.code) throw new BadMail('The sign-in didn’t return a code. Try again.');
    const app = await this.app(provider);
    if (!app) throw new BadMail('Add the app’s client ID and secret first.');
    const tokens = await this.token(provider, app, {
      grant_type: 'authorization_code',
      code: query.code,
      redirect_uri: p.redirectUri,
      code_verifier: p.verifier,
    });
    if (!tokens.refresh) {
      throw new BadMail(
        provider === 'microsoft'
          ? 'Microsoft didn’t allow offline access. Check that offline_access is among the app’s permissions.'
          : 'Google didn’t give lasting access. Remove Lelo at myaccount.google.com/permissions, then sign in again.',
      );
    }
    const email = await this.whoIs(provider, tokens.access);
    const existing = await this.db
      .select()
      .from(mailAccounts)
      .where(and(eq(mailAccounts.provider, provider), eq(mailAccounts.email, email)));
    if (existing[0]) {
      await this.db.update(mailAccounts).set({ refreshToken: seal(tokens.refresh), error: null, enabled: true }).where(eq(mailAccounts.id, existing[0].id));
    } else {
      await this.db.insert(mailAccounts).values({
        id: randomUUID(),
        provider,
        email,
        refreshToken: seal(tokens.refresh),
      });
    }
    return email;
  }

  private async token(provider: MailProvider, app: AppConfig, fields: Record<string, string>): Promise<{ access: string; refresh: string | null }> {
    const url = provider === 'microsoft' ? `${msBase(app.audience)}/token` : 'https://oauth2.googleapis.com/token';
    const extra: Record<string, string> = provider === 'microsoft' ? { scope: MS_SCOPE } : {};
    const res = await this.http(url, {
      method: 'POST',
      headers: FORM,
      body: form({
        client_id: app.clientId,
        client_secret: app.clientSecret,
        ...extra,
        ...fields,
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      access_token?: unknown;
      refresh_token?: unknown;
      error?: unknown;
    } | null;
    if (res.status !== 200 || typeof body?.access_token !== 'string') {
      if (body?.error === 'invalid_grant') throw new BadMail('Signed out by the service. Sign in again.');
      if (body?.error === 'invalid_client') throw new BadMail('The client ID or secret isn’t right, or the secret has expired.');
      throw new BadMail(said(body, `The sign-in service answered ${res.status}`));
    }
    return {
      access: body.access_token,
      refresh: typeof body.refresh_token === 'string' ? body.refresh_token : null,
    };
  }

  private async get(url: string, access: string): Promise<unknown> {
    const res = await this.http(url, {
      headers: {
        Authorization: `Bearer ${access}`,
        Accept: 'application/json',
      },
    });
    const body = await res.json().catch(() => null);
    if (res.status !== 200) throw new BadMail(said(body, `The mail service answered ${res.status}`));
    return body;
  }

  private async whoIs(provider: MailProvider, access: string): Promise<string> {
    if (provider === 'microsoft') {
      const me = (await this.get('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', access)) as {
        mail?: string | null;
        userPrincipalName?: string;
      };
      return String(me.mail || me.userPrincipalName || 'Outlook').slice(0, 300);
    }
    const me = (await this.get('https://gmail.googleapis.com/gmail/v1/users/me/profile', access)) as { emailAddress?: string };
    return String(me.emailAddress || 'Gmail').slice(0, 300);
  }

  // ---- Accounts ----

  async setEnabled(id: string, enabled: unknown): Promise<boolean> {
    if (typeof enabled !== 'boolean') throw new BadMail('Say on or off.');
    const rows = await this.db.update(mailAccounts).set({ enabled }).where(eq(mailAccounts.id, id)).returning({ id: mailAccounts.id });
    return rows.length > 0;
  }

  async removeAccount(id: string): Promise<void> {
    await this.db.delete(mailAccounts).where(eq(mailAccounts.id, id));
  }

  /** Picked-out messages from switched-on accounts, newest first. */
  async items(): Promise<MailItem[]> {
    const on = await this.db.select({ id: mailAccounts.id }).from(mailAccounts).where(eq(mailAccounts.enabled, true));
    if (!on.length) return [];
    const rows = await this.db
      .select()
      .from(mailItems)
      .where(
        and(
          inArray(
            mailItems.accountId,
            on.map((a) => a.id),
          ),
          gte(mailItems.receivedAt, new Date(this.now() - MAIL_DAYS * DAY_MS)),
        ),
      );
    return rows.sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime()).map((r) => r.data as MailItem);
  }

  // ---- Reading ----

  /** Reads every switched-on account last read 15 minutes ago or more (or all of them, when forced). */
  async check(force = false): Promise<void> {
    // A read already going (say, the one right after a sign-in) is waited for, not doubled.
    if (this.running) return this.running;
    this.running = this.run(force).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(force: boolean): Promise<void> {
    {
      const t = this.now();
      await this.db.delete(mailItems).where(lt(mailItems.receivedAt, new Date(t - MAIL_DAYS * DAY_MS)));
      const accounts = await this.db.select().from(mailAccounts).where(eq(mailAccounts.enabled, true));
      const timeZone = accounts.length ? await ownerTimeZone(this.db) : 'UTC';
      // New rules: what is kept is sorted again by them (a message they no longer pick out goes),
      // and each account is read again from two weeks back, so mail they now cover isn't missed.
      // An account that can't be read now does it when it can; nothing kept is lost meanwhile.
      const [stored] = await this.db.select({ value: serverValues.value }).from(serverValues).where(eq(serverValues.name, RULES));
      const rescan = stored?.value !== String(MAIL_RULES_VERSION);
      if (rescan) {
        const value = String(MAIL_RULES_VERSION);
        await this.db.transaction(async (tx) => {
          for (const row of await tx.select({ id: mailItems.id, data: mailItems.data }).from(mailItems)) {
            const item = row.data as MailItem;
            const rule = classifyMail(item, item.receivedDay);
            if (!rule) await tx.delete(mailItems).where(eq(mailItems.id, row.id));
            else if (rule.kind !== item.kind || rule.due !== item.due) {
              await tx.update(mailItems).set({ data: { ...item, kind: rule.kind, due: rule.due } }).where(eq(mailItems.id, row.id));
            }
          }
          await tx.update(mailAccounts).set({ checkedAt: null });
          await tx.insert(serverValues).values({ name: RULES, value }).onConflictDoUpdate({ target: serverValues.name, set: { value } });
        });
        this.seen.clear();
        accounts.forEach((a) => (a.checkedAt = null));
      }
      for (const a of accounts) {
        const last = Math.max(a.checkedAt?.getTime() ?? 0, this.tried.get(a.id) ?? 0);
        if (!rescan && !force && last && t - last < EVERY_MS) continue;
        this.tried.set(a.id, t);
        try {
          await this.read(a, timeZone, t);
          // checkedAt is where the next read starts, so it moves only when a read worked.
          await this.db.update(mailAccounts).set({ checkedAt: new Date(t), error: null }).where(eq(mailAccounts.id, a.id));
        } catch (err) {
          const error = err instanceof BadMail ? err.message : 'Lelo couldn’t reach the mail service.';
          if (!(err instanceof BadMail)) console.error('mail', a.provider, err);
          await this.db.update(mailAccounts).set({ error }).where(eq(mailAccounts.id, a.id));
        }
      }
    }
  }

  private async read(a: typeof mailAccounts.$inferSelect, timeZone: string, t: number): Promise<void> {
    const provider = a.provider as MailProvider;
    const app = await this.app(provider);
    if (!app) throw new BadMail('The app was removed. Add it again in Connections.');
    const refreshToken = open(a.refreshToken);
    const tokens = await this.token(provider, app, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    if (tokens.refresh && tokens.refresh !== refreshToken) {
      await this.db.update(mailAccounts).set({ refreshToken: seal(tokens.refresh) }).where(eq(mailAccounts.id, a.id));
    }
    // From an hour before the last read (so nothing slips between reads), at most two weeks back.
    const since = Math.max(t - MAIL_DAYS * DAY_MS, a.checkedAt ? a.checkedAt.getTime() - 60 * 60_000 : 0);
    const seen = this.seenFor(a.id);
    const found = provider === 'microsoft' ? await this.readOutlook(tokens.access, since) : await this.readGmail(tokens.access, since, a.email, seen);
    for (const m of found) {
      const day = localMoment(m.at, timeZone).day;
      const rule = classifyMail(m, day);
      if (!rule) continue;
      const item: MailItem = {
        id: `${a.id}:${m.id}`.slice(0, 250),
        accountId: a.id,
        provider,
        kind: rule.kind,
        from: m.from.slice(0, 200),
        subject: (m.subject || '(no subject)').slice(0, 300),
        preview: m.preview.replace(/\s+/g, ' ').trim().slice(0, 300),
        receivedDay: day,
        link: m.link,
        due: rule.due,
      };
      await this.db
        .insert(mailItems)
        .values({
          id: item.id,
          accountId: a.id,
          data: item,
          receivedAt: new Date(m.at),
        })
        .onConflictDoNothing();
    }
    // Only now, with the whole batch kept, are these skipped next time; a failed read leaves them to read again.
    if (provider === 'google') for (const m of found) seen.add(m.id);
  }

  private async readOutlook(access: string, since: number): Promise<Found[]> {
    const q = form({
      $select: 'id,subject,from,bodyPreview,receivedDateTime,webLink',
      $filter: `receivedDateTime ge ${new Date(since).toISOString()}`,
      $orderby: 'receivedDateTime desc',
      $top: String(MAX_MESSAGES),
    });
    type Page = {
      value?: {
        id: string;
        subject?: string;
        bodyPreview?: string;
        receivedDateTime?: string;
        webLink?: string;
        from?: { emailAddress?: { name?: string; address?: string } };
      }[];
      '@odata.nextLink'?: string;
    };
    const all: NonNullable<Page['value']> = [];
    let url: string | undefined = `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?${q}`;
    for (let page = 0; url && page < MAX_PAGES; page++) {
      const body = (await this.get(url, access)) as Page;
      all.push(...(body.value ?? []));
      const next = body['@odata.nextLink'];
      url = typeof next === 'string' && next.startsWith('https://graph.microsoft.com/') ? next : undefined;
    }
    return all.map((m) => {
      const name = m.from?.emailAddress?.name ?? '';
      const address = m.from?.emailAddress?.address ?? '';
      return {
        id: m.id,
        from: name && address ? `${name} <${address}>` : name || address,
        subject: m.subject ?? '',
        preview: m.bodyPreview ?? '',
        at: m.receivedDateTime ? Date.parse(m.receivedDateTime) : this.now(),
        link: typeof m.webLink === 'string' && m.webLink.startsWith('https://') ? m.webLink.slice(0, 2000) : null,
      };
    });
  }

  private seenFor(accountId: string): Set<string> {
    let s = this.seen.get(accountId);
    if (!s || s.size > 2000) this.seen.set(accountId, (s = new Set()));
    return s;
  }

  private async readGmail(access: string, since: number, email: string, seen: Set<string>): Promise<Found[]> {
    const ids: string[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const q = form({
        q: `in:inbox after:${Math.floor(since / 1000)}`,
        maxResults: String(MAX_MESSAGES),
        ...(pageToken ? { pageToken } : {}),
      });
      const list = (await this.get(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${q}`, access)) as { messages?: { id: string }[]; nextPageToken?: string };
      ids.push(...(list.messages ?? []).map((m) => m.id));
      pageToken = typeof list.nextPageToken === 'string' ? list.nextPageToken : undefined;
      if (!pageToken) break;
    }
    const out: Found[] = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      const m = (await this.get(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
        access,
      )) as {
        id: string;
        snippet?: string;
        internalDate?: string;
        payload?: { headers?: { name: string; value: string }[] };
      };
      const header = (n: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? '';
      out.push({
        id: m.id,
        from: header('from'),
        subject: header('subject'),
        preview: decodeEntities(m.snippet ?? ''),
        at: m.internalDate ? Number(m.internalDate) : this.now(),
        link: `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#all/${encodeURIComponent(m.id)}`,
      });
    }
    return out;
  }
}

interface Found {
  id: string;
  from: string;
  subject: string;
  preview: string;
  at: number;
  link: string | null;
}

/** Gmail's snippets come HTML-escaped. */
function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Reads mail every few minutes in the background. */
export function startMail(mail: Mail, everyMs = 60_000): { stop(): void } {
  const timer = setInterval(() => void mail.check().catch(console.error), everyMs);
  timer.unref();
  void mail.check().catch(console.error);
  return { stop: () => clearInterval(timer) };
}
