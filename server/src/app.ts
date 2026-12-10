import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import helmet from 'helmet';
import { isYmd, type AccessKeysResponse, type ApiError, type Health, type Me, type NewAccessKey } from '@kudo/shared';
import { BadAccessKey, createAccessKey, listAccessKeys, removeAccessKey } from './auth/accessKeys.js';
import { findAccount } from './auth/account.js';
import { newDeviceMark, readDeviceMark } from './auth/device.js';
import { verifyPassword } from './auth/password.js';
import { FailureLimiter } from './auth/rateLimit.js';
import { createSession, deleteSession, findSession, type SessionUser } from './auth/sessions.js';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { BadCalendar, Calendars, type FetchText } from './calendar.js';
import { BadMail, isProvider, Mail } from './mail.js';
import { BadSubscription, pushKeys, readSubscription, rememberSubject, removeDevice, saveDevice, sendTest, webPushSender, type Sender } from './push.js';
import { connectorHandler } from './connector.js';
import { BadSync, readSyncRequest, sync } from './sync.js';
import { PRIVACY_HTML } from './privacy.js';

const COOKIE = 'kudo_session';
/** Marks a device that has signed in before; see auth/device.ts. */
const DEVICE_COOKIE = 'kudo_device';
const YEAR = 365 * 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

declare module 'express-serve-static-core' {
  interface Request {
    session?: SessionUser;
  }
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

function fail(res: Response, status: number, error: string): void {
  res.status(status).json({ error } satisfies ApiError);
}

export function createApp(config: Config, db: Db, options: { sender?: Sender; fetchCalendar?: FetchText; calendars?: Calendars; mail?: Mail } = {}) {
  const sender = options.sender ?? webPushSender;
  const cals = options.calendars ?? new Calendars(db, options.fetchCalendar);
  const mail = options.mail ?? new Mail(db);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // React sets style attributes for a few computed values (progress, colours).
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          manifestSrc: ["'self'"],
          workerSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      // HSTS belongs to the HTTPS proxy in front; set here it would also apply to plain local runs.
      strictTransportSecurity: false,
    }),
  );

  const api = express.Router();
  api.use(express.json({ limit: '2mb' }));
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // A page on another site must not be able to make this browser change anything here.
  api.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const origin = req.headers.origin;
    const site = req.headers['sec-fetch-site'];
    let sameOrigin = true;
    if (origin) {
      try {
        sameOrigin = new URL(origin).host === req.headers.host;
      } catch {
        sameOrigin = false;
      }
    } else if (typeof site === 'string') {
      sameOrigin = site === 'same-origin' || site === 'none';
    }
    if (!sameOrigin) return fail(res, 403, 'This request came from another site.');
    next();
  });

  const setCookie = (req: Request, res: Response, token: string, expires: Date) => {
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', expires });
  };

  const loadSession: RequestHandler = async (req, res, next) => {
    const token = readCookie(req, COOKIE);
    if (token) {
      req.session = await findSession(db, token, config.sessionDays);
      if (req.session?.renewedUntil) setCookie(req, res, token, req.session.renewedUntil);
    }
    next();
  };
  api.use(loadSession);

  const requireSession: RequestHandler = (req, res, next) => {
    if (!req.session) return fail(res, 401, 'Not signed in.');
    next();
  };

  api.get('/health', async (_req, res) => {
    await db.execute('select 1');
    res.json({ ok: true, version: config.version } satisfies Health);
  });

  api.get('/me', requireSession, (req, res) => {
    res.json({ username: req.session!.username } satisfies Me);
  });

  // Five wrong passwords from one address, or fifty in total, pause sign-in for up to 15 minutes.
  // A device that has signed in before is spared the pause that strangers set off (the fifty in total),
  // so a flood of wrong passwords from elsewhere can't lock the owner out; its own wrong tries still count.
  const perAddress = new FailureLimiter(5, 15 * MINUTE);
  const perDevice = new FailureLimiter(5, 15 * MINUTE);
  const overall = new FailureLimiter(50, 15 * MINUTE);

  api.post('/login', async (req, res) => {
    const password: unknown = (req.body as { password?: unknown } | undefined)?.password;
    if (typeof password !== 'string' || password.length === 0 || password.length > 200) {
      return fail(res, 400, 'Enter your password.');
    }
    const address = req.ip ?? 'unknown';
    const device = await readDeviceMark(db, readCookie(req, DEVICE_COOKIE));
    const wait = device
      ? Math.max(perAddress.retryAfter(address), perDevice.retryAfter(device))
      : Math.max(perAddress.retryAfter(address), overall.retryAfter('all'));
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      return fail(res, 429, `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} minutes.`);
    }
    // The try is counted as a failure before anything slow runs, so a burst of parallel tries cannot slip past the limit.
    // It is taken back if the password turns out to be right.
    perAddress.fail(address);
    if (device) perDevice.fail(device);
    else overall.fail('all');
    const account = await findAccount(db);
    if (!account) return fail(res, 503, 'Lelo has no account yet. Set KUDO_PASSWORD on the server and restart it.');
    if (!(await verifyPassword(password, account.passwordHash))) {
      return fail(res, 401, 'That password is not right.');
    }
    perAddress.clear(address);
    if (device) perDevice.clear(device);
    else overall.forgetOne('all');
    res.cookie(DEVICE_COOKIE, await newDeviceMark(db), { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/api/login', maxAge: YEAR });
    const { token, expiresAt } = await createSession(db, account.id, req.headers['user-agent'], config.sessionDays);
    setCookie(req, res, token, expiresAt);
    res.json({ username: account.username } satisfies Me);
  });

  api.post('/logout', async (req, res) => {
    if (req.session) await deleteSession(db, req.session.sessionId);
    res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });
    res.status(204).end();
  });

  // Sends this device's changes and returns everyone's changes since it last asked.
  api.post('/sync', requireSession, async (req, res) => {
    let request;
    try {
      request = readSyncRequest(req.body);
    } catch (err) {
      if (err instanceof BadSync) return fail(res, 400, err.message);
      throw err;
    }
    res.json(await sync(db, request.since, request.ops));
  });

  // Notifications. The public key lets a device sign up; the server keeps the private one.
  api.get('/push/key', requireSession, async (_req, res) => {
    res.json({ publicKey: (await pushKeys(db)).publicKey });
  });

  api.post('/push/devices', requireSession, async (req, res) => {
    let device;
    try {
      device = readSubscription(req.body);
    } catch (err) {
      if (err instanceof BadSubscription) return fail(res, 400, err.message);
      throw err;
    }
    await saveDevice(db, device, req.session!.sessionId, req.headers['user-agent']);
    await rememberSubject(db, req.headers.origin);
    res.status(204).end();
  });

  api.post('/push/devices/remove', requireSession, async (req, res) => {
    const endpoint: unknown = (req.body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length > 2000) return fail(res, 400, 'Say which device.');
    await removeDevice(db, endpoint);
    res.status(204).end();
  });

  api.post('/push/test', requireSession, async (req, res) => {
    const endpoint: unknown = (req.body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length > 2000) return fail(res, 400, 'Say which device.');
    const result = await sendTest(db, endpoint, { title: 'Notifications are on', body: 'Reminders from Lelo will look like this.', url: '/settings', tag: 'test' }, sender);
    if (result.ok) return res.json({ sent: 1 });
    if (result.reason !== 'refused') return fail(res, 404, 'This device is not signed up for notifications. Turn them off and on again.');
    const said = result.status ? `answered ${result.status}` : 'couldn’t be reached';
    return fail(res, 502, `The notification service ${said}, so the test wasn’t delivered. Turn notifications off and on again here, then send another test.`);
  });

  // Calendars, read by their private links. The links stay here; devices see names and events.
  const calendarError = (res: Response, err: unknown) => {
    if (err instanceof BadCalendar) return fail(res, 400, err.message);
    throw err;
  };

  api.get('/calendars', requireSession, async (_req, res) => {
    res.json(await cals.list());
  });

  api.post('/calendars', requireSession, async (req, res) => {
    const body = (req.body ?? {}) as { name?: unknown; url?: unknown };
    try {
      res.status(201).json(await cals.add(body.name, body.url));
    } catch (err) {
      calendarError(res, err);
    }
  });

  api.post('/calendars/:id', requireSession, async (req, res) => {
    try {
      const info = await cals.update(String(req.params.id), (req.body ?? {}) as { enabled?: unknown; name?: unknown });
      if (!info) return fail(res, 404, 'No such calendar.');
      res.json(info);
    } catch (err) {
      calendarError(res, err);
    }
  });

  api.post('/calendars/:id/remove', requireSession, async (req, res) => {
    await cals.remove(String(req.params.id));
    res.status(204).end();
  });

  api.get('/calendar/events', requireSession, async (req, res) => {
    const from = req.query.from;
    const to = req.query.to;
    if (!isYmd(from) || !isYmd(to) || from > to) return fail(res, 400, 'Give from and to as days.');
    res.json(await cals.events(from, to));
  });

  // Mail, for suggestions. App IDs, secrets and tokens stay here; devices see addresses and picked-out messages.
  const mailError = (res: Response, err: unknown) => {
    if (err instanceof BadMail) return fail(res, 400, err.message);
    throw err;
  };
  // Behind Caddy the request reaches here over plain http; the address people use is https.
  const origin = (req: Request) => {
    const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0]!.trim();
    return `${forwarded === 'https' ? 'https' : req.protocol}://${req.get('host')}`;
  };

  api.get('/mail', requireSession, async (req, res) => {
    res.json(await mail.status(origin(req)));
  });

  api.post('/mail/apps/:provider', requireSession, async (req, res) => {
    const provider = req.params.provider;
    if (!isProvider(provider)) return fail(res, 404, 'No such mail service.');
    try {
      await mail.saveApp(provider, (req.body ?? {}) as Record<string, unknown>);
      res.json(await mail.status(origin(req)));
    } catch (err) {
      mailError(res, err);
    }
  });

  api.post('/mail/apps/:provider/remove', requireSession, async (req, res) => {
    const provider = req.params.provider;
    if (!isProvider(provider)) return fail(res, 404, 'No such mail service.');
    await mail.removeApp(provider);
    res.json(await mail.status(origin(req)));
  });

  // A page the browser is sent to (not a fetch), so it answers with redirects back to Connections.
  const back = (res: Response, params: Record<string, string>) => res.redirect(303, `/connections?${new URLSearchParams(params)}`);

  api.get('/mail/:provider/start', async (req, res) => {
    const provider = req.params.provider;
    if (!isProvider(provider)) return fail(res, 404, 'No such mail service.');
    if (!req.session) return res.redirect(303, '/');
    try {
      res.redirect(303, await mail.start(provider, `${origin(req)}/api/mail/${provider}/callback`, req.session.sessionId));
    } catch (err) {
      if (err instanceof BadMail) return back(res, { mailError: err.message });
      throw err;
    }
  });

  api.get('/mail/:provider/callback', async (req, res) => {
    const provider = req.params.provider;
    if (!isProvider(provider)) return fail(res, 404, 'No such mail service.');
    if (!req.session) return res.redirect(303, '/');
    try {
      const email = await mail.finish(provider, req.query as Record<string, unknown>, req.session.sessionId);
      void mail.check(true).catch(console.error);
      back(res, { mailAdded: email });
    } catch (err) {
      if (err instanceof BadMail) return back(res, { mailError: err.message });
      throw err;
    }
  });

  api.post('/mail/accounts/:id', requireSession, async (req, res) => {
    try {
      if (!(await mail.setEnabled(String(req.params.id), (req.body as { enabled?: unknown } | undefined)?.enabled))) return fail(res, 404, 'No such account.');
      res.json(await mail.status(origin(req)));
    } catch (err) {
      mailError(res, err);
    }
  });

  api.post('/mail/accounts/:id/remove', requireSession, async (req, res) => {
    await mail.removeAccount(String(req.params.id));
    res.json(await mail.status(origin(req)));
  });

  api.post('/mail/check', requireSession, async (req, res) => {
    await mail.check(true);
    res.json(await mail.status(origin(req)));
  });

  api.get('/mail/items', requireSession, async (_req, res) => {
    res.json({ items: await mail.items() });
  });

  // Access keys for Claude. A key is shown once, here, when it is made; after that only its name and dates.
  const connectorUrl = (req: Request) => `${origin(req)}/mcp`;

  api.get('/access-keys', requireSession, async (req, res) => {
    res.json({ keys: await listAccessKeys(db), url: connectorUrl(req) } satisfies AccessKeysResponse);
  });

  api.post('/access-keys', requireSession, async (req, res) => {
    try {
      const { key } = await createAccessKey(db, (req.body as { name?: unknown } | undefined)?.name);
      res.status(201).json({ key, keys: await listAccessKeys(db), url: connectorUrl(req) } satisfies NewAccessKey);
    } catch (err) {
      if (err instanceof BadAccessKey) return fail(res, 400, err.message);
      throw err;
    }
  });

  api.post('/access-keys/:id/remove', requireSession, async (req, res) => {
    await removeAccessKey(db, String(req.params.id));
    res.json({ keys: await listAccessKeys(db), url: connectorUrl(req) } satisfies AccessKeysResponse);
  });

  api.use((_req, res) => fail(res, 404, 'Not found.'));
  app.use('/api', api);

  // The connector for Claude. It sits outside /api on purpose: it takes an access key, never the sign-in cookie.
  app.all('/mcp', express.json({ limit: '1mb' }), connectorHandler(db, config.version));

  // Public: Google asks for it before an app with Gmail access can be published.
  app.get('/privacy', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(PRIVACY_HTML);
  });

  // The built web app. Hashed files are cached for good; everything else is checked on each load.
  if (config.webDir && existsSync(path.join(config.webDir, 'index.html'))) {
    app.use(
      express.static(config.webDir, {
        index: false,
        setHeaders(res, file) {
          const hashed = file.includes(`${path.sep}assets${path.sep}`);
          res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
        },
      }),
    );
    app.get(/.*/, (req, res, next) => {
      if (path.extname(req.path)) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(config.webDir, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).type('text/plain').send('Not found');
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (status && status >= 400 && status < 500) return fail(res, status, 'That request could not be read.');
    console.error(err);
    fail(res, 500, 'Something went wrong on the server.');
  });

  return app;
}
