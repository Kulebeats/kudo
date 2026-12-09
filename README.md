# Lelo

Kule's to-do app for phone and PC, replacing Microsoft To Do. An installable web app (PWA) with its own server.

Current version: **0.9.2**. See [CHANGELOG.md](CHANGELOG.md).

Lelo was called KuDo until 0.9.2. The repository, the server folder, the database and the `KUDO_*` settings keep the old name, so nothing has to move.

- What Lelo is and does: [docs/SPEC.md](docs/SPEC.md)
- How it gets built, version by version: [docs/BUILD-PLAN.md](docs/BUILD-PLAN.md)
- How versions and tags work: [VERSIONING.md](VERSIONING.md)
- Design source of truth: the prototype canvas at https://claude.ai/artifact/K9u17mbZu1nNyvZhjaj857. A snapshot of its source is kept in `design/prototype/` on the PC only; `.gitignore` keeps it out of this public repository because its sample tasks hold real names.

## Run it with Docker

Needs Docker with Compose.

```sh
cp .env.example .env     # then fill in POSTGRES_PASSWORD and KUDO_PASSWORD
docker compose up -d --build
```

Open http://localhost:3000 and sign in with `KUDO_PASSWORD`. The password is read only on the first start, to create the account. To change it later:

```sh
docker compose exec app node server/dist/scripts/set-password.js
```

It asks for the new password and signs every device out.

Installing to a phone's home screen needs an `https` address, so it works on `localhost` on the PC but not over the network until Lelo is behind a domain with HTTPS. `deploy/Caddyfile.example` shows the proxy site for that.

## Develop

Needs Node 22 and PostgreSQL.

```sh
npm install
cp .env.example .env     # set DATABASE_URL and KUDO_PASSWORD
npm run dev              # API on :3000, web app on :5173 with live reload
```

| Command | What it does |
| --- | --- |
| `npm run check` | Type check, lint and unit tests |
| `npm run build` | Builds the web app and the server into `web/dist` and `server/dist` |
| `npm run e2e` | Browser tests at phone and PC sizes against the built app (needs a `kudo_e2e` database) |
| `npm run db:generate` | Writes a migration after a change to `server/src/db/schema.ts` |
| `npm run icons` | Redraws the app icons |

Unit tests use `TEST_DATABASE_URL` (default `postgres://kudo:kudo-local-only@localhost:5432/kudo_test`), and end-to-end tests use `E2E_DATABASE_URL`.

## Layout

```
shared/   the data model, field rules and quick-add parser, used by both sides
server/   Express API, sign-in, sync (PostgreSQL through Drizzle); serves the built web app
web/      React app: device-first store (IndexedDB), tokens, components, phone and PC shells
e2e/      Playwright tests
deploy/   example reverse-proxy site
```

## Images

Each version tag (`v0.1.0`) publishes `ghcr.io/kulebeats/kudo` for `linux/amd64` and `linux/arm64`, so the same tag runs on an x86 or an ARM server.
