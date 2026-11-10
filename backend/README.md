# BalanceVault Backend

Standalone Express API for account registration, onboarding, administration, and audit access. This project implements the requirements supplied in the workspace prompt. The official Snovasys challenge statement was not included, so any additional challenge-specific behavior remains unverified.

This is a hiring-challenge backend, not a production financial service. It does not implement balances, payments, transfers, or real-money operations.

## Architecture

- Express 5 API, organized into routes, middleware, and services.
- PostgreSQL accessed through Prisma. Schema migrations are separate from the runtime database account.
- Argon2id password hashes and 15-minute HS256 bearer tokens. Roles and account active-state are reloaded from PostgreSQL for each protected request.
- Redis-backed shared API and authentication rate limits. Health checks remain available during throttling.
- Audit events are written alongside account and administrative changes. Runtime SQL grants allow audit reads/inserts only.
- First-admin creation is an operator-run CLI command. There is no public admin-registration endpoint.

## Requirements

- Node.js 22 or newer and npm.
- PostgreSQL and Redis reachable from the backend.
- A PostgreSQL migration-owner account and a separate runtime account; see [DATABASE.md](DATABASE.md).

## Setup

From `backend/`:

```powershell
npm install
Copy-Item .env.example .env
```

Set `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `REDIS_URL`, and a fresh random `JWT_SECRET` in the local environment. Keep `.env` out of source control. The runtime URL must use `balancevault_app`; the migration URL and first-admin CLI must use `balancevault_owner`.

Provision PostgreSQL roles and the database, then apply the Prisma migration and runtime grants as described in [DATABASE.md](DATABASE.md):

```powershell
npm run db:generate
npm run db:migrate
```

Apply `prisma/roles.sql` as a database administrator after the migration has created the tables. Start Redis and then run:

```powershell
npm run dev
```

The API listens on port 3000 by default. Liveness is `GET /health/live`; readiness is `GET /health/ready` and returns 503 unless PostgreSQL and Redis respond.

## First Administrator

The bootstrap command requires the `balancevault_owner` database role and checks its user-role and audit insert privileges before proceeding. Inject `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` temporarily through a secrets manager or protected process environment, then run:

```powershell
npm run admin:bootstrap
```

The command takes a PostgreSQL advisory lock, creates an administrator only if none exists, and writes the bootstrap audit event in the same transaction. Re-running it does not create duplicates; after the first administrator exists, the bootstrap credentials can be unset. The command does not print credentials or hashes. Never commit bootstrap values or leave them configured in a long-lived environment.

## Tests

```powershell
npm test
npm run test:integration
```

The unit suite uses dependency stubs and covers authentication, role boundaries, onboarding ownership, bootstrap behavior, audit access, and rate limiting. The real PostgreSQL role and Redis-store integration tests are opt-in. Set `TEST_OWNER_DATABASE_URL`, `TEST_RUNTIME_DATABASE_URL`, and `TEST_REDIS_URL` to dedicated test services before running integration tests. They do not create or delete account data, but use a migrated database with the grants applied.

## Documentation

- [API.md](API.md): routes, payloads, authorization, errors, and onboarding states.
- [DATABASE.md](DATABASE.md): schema, migrations, role provisioning, and privileges.
- [THREATS.md](THREATS.md): threat model, controls, and residual risks.
- [PROMPTS.md](PROMPTS.md): genuine AI-use notes and implementation corrections.