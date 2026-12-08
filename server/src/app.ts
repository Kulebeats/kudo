import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import helmet from 'helmet';
import type { ApiError, Health, Me } from '@kudo/shared';
import { findAccount } from './auth/account.js';
import { verifyPassword } from './auth/password.js';
import { FailureLimiter } from './auth/rateLimit.js';
import { createSession, deleteSession, findSession, type SessionUser } from './auth/sessions.js';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { BadSync, readSyncRequest, sync } from './sync.js';

const COOKIE = 'kudo_session';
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

export function createApp(config: Config, db: Db) {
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
  const perAddress = new FailureLimiter(5, 15 * MINUTE);
  const overall = new FailureLimiter(50, 15 * MINUTE);

  api.post('/login', async (req, res) => {
    const password: unknown = (req.body as { password?: unknown } | undefined)?.password;
    if (typeof password !== 'string' || password.length === 0 || password.length > 200) {
      return fail(res, 400, 'Enter your password.');
    }
    const address = req.ip ?? 'unknown';
    const wait = Math.max(perAddress.retryAfter(address), overall.retryAfter('all'));
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      return fail(res, 429, `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} minutes.`);
    }
    // The try is counted as a failure before anything slow runs, so a burst of parallel tries cannot slip past the limit.
    // It is taken back if the password turns out to be right.
    perAddress.fail(address);
    overall.fail('all');
    const account = await findAccount(db);
    if (!account) return fail(res, 503, 'KuDo has no account yet. Set KUDO_PASSWORD on the server and restart it.');
    if (!(await verifyPassword(password, account.passwordHash))) {
      return fail(res, 401, 'That password is not right.');
    }
    perAddress.clear(address);
    overall.forgetOne('all');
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

  api.use((_req, res) => fail(res, 404, 'Not found.'));
  app.use('/api', api);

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
