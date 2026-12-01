# UnityFund

A complete Next.js App Router rewrite of [developerPraveen-code/UnityFund](https://github.com/developerPraveen-code/UnityFund). One application, one Node service, one HTTP port. The PHP and Flask servers are no longer needed.

## Run

Requires Node.js 20.9 or newer (Node 24 recommended).

```sh
npm ci
npm run dev
```

Open http://localhost:3000. `APP_CONTAINER_PORT` controls both development and production; `PORT` is a fallback. The server binds to `0.0.0.0`.

```sh
npm run build
APP_CONTAINER_PORT=8080 npm start
```

PowerShell: `$env:APP_CONTAINER_PORT='8080'; npm start`.

With no database or identity configuration, the app starts in demo mode as a fundraiser. Use the avatar menu or Settings to switch among all four roles. Demo data persists in `.data/unityfund`. This is **embedded PostgreSQL via PGlite**, not SQLite, and runs inside the single Next.js process. Use one process for this local demo; do not share its data directory between running processes. Set `PGLITE_DATA_DIR` to choose a different persistent directory.

## Production PostgreSQL and Auth0

Copy `.env.example` to `.env.local`, then configure:

```dotenv
DEMO_MODE=false
DATABASE_URL=postgresql://user:password@host:5432/unityfund
SESSION_SECRET=at-least-32-cryptographically-random-characters
APP_BASE_URL=https://your-domain.example
AUTH0_DOMAIN=your-tenant.auth0.com
AUTH0_CLIENT_ID=your-client-id
AUTH0_CLIENT_SECRET=your-client-secret
APP_CONTAINER_PORT=3000
```

Use your PostgreSQL provider's verified TLS settings in the connection URL. No certificate verification is disabled by the app. Schema initialization is transactional and non-destructive, creating only `uf_`-prefixed tables. Production databases are **not seeded with demo users**. The old application's existing tables are not imported or overwritten automatically; export and map historical data before a live cutover.

Auth0 callback URL: `https://your-domain.example/api/auth/callback`. Accounts are provisioned by an administrator and matched to the verified Auth0 email, then bound to its subject identifier. Roles come from PostgreSQL, never from client input or a fallback user. Suspensions take effect on the next request. Sessions are signed, HTTP-only, same-site cookies; writes check the request origin. Use HTTPS in production.

Provision the first administrator from this checkout (the command loads `.env.local`):

```sh
npm run provision-admin -- admin@example.com "Workspace Admin"
```

Then sign in as that administrator and create the fundraiser, supporter, and platform manager accounts. The manager creates categories before the fundraiser publishes campaigns. Auth0 credentials are not included; live identity-provider verification requires your tenant.

### Microsoft Entra ID

For a single-tenant Entra Web registration, set `OIDC_ISSUER_URL=https://login.microsoftonline.com/<tenant-id>/v2.0`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` in `.env.local`. Register `/api/auth/callback` on the app's public URL, including any configured base path. Supply the user's Entra Object ID when provisioning the first administrator.

```sh
npm run provision-admin -- admin@example.com "Workspace Admin" <entra-user-object-id>
```

UnityFund matches Entra users by their tenant ID and user Object ID.

## Included workflows

- Fundraiser: create/edit campaigns, search/filter, pause/reactivate/complete campaigns, completed history, campaign views and save counts, supporter activity, charts, CSV exports.
- Supporter (`donee` in the original): discover campaigns, read details, save/unsave, record contributions, search contribution history.
- User administrator: create and update accounts and linked profile details, search, change roles/permissions, suspend/reactivate accounts.
- Platform manager: create/edit/suspend categories, campaign overview, daily/weekly/monthly/quarterly reporting, CSV export.
- Responsive layouts, keyboard-accessible dialogs, form validation, empty states, error feedback, and session handling.

Contributions are accounting records, **not payment transactions**. The interface explicitly states that no money is charged. Payment processing was outside the original app's scope.

## Container

```sh
docker build -t unityfund .
docker run --rm -p 3000:3000 --env-file .env.production unityfund
```

The container runs one Next.js service on `APP_CONTAINER_PORT`. Supply PostgreSQL as an external database through `DATABASE_URL`. For a persistent container demo, set `DEMO_MODE=true` and mount a writable volume at `/app/.data` instead. There is no separate frontend server, API server, or database service bundled into the container.

## Validation

```sh
npm run typecheck
npm test
npm run build
```

Database tests exercise the actual embedded PostgreSQL engine: ledger consistency, duplicate favorites, transaction rollback, and input validation. `GET /api/health` checks database readiness. `tests/smoke.mjs` exercises HTTP roles, access checks, and contribution persistence against a running **disposable demo** (it creates test records).

Images use Unsplash; fonts use Google Fonts with system font fallbacks. Campaign cover URLs may be replaced with your own HTTPS assets. The upstream checkout in `source-unityfund/` is retained locally for reference and excluded from the application, build, container, and Git tracking.
