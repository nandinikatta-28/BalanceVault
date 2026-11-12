# Database

## Schema

The PostgreSQL schema is defined in `prisma/schema.prisma`; the initial migration is `prisma/migrations/20261110000000_init/migration.sql`.

| Table | Purpose and constraints |
| --- | --- |
| `users` | UUID primary key, unique normalized email, Argon2id hash, display name, `USER`/`ADMIN` enum, active flag, timestamps. Role and active-state are indexed. |
| `onboardings` | One row per user (`userId` unique), validated account-holder details, `DRAFT`/`SUBMITTED`/`APPROVED`/`REJECTED` state, timestamps, optional reviewer and note. User deletion is restricted; reviewer deletion sets the reference to null. |
| `audit_logs` | UUID primary key, optional acting user, action, resource type/ID, JSON metadata, timestamp. Indexed by time, actor/time, and resource. Actor deletion sets the reference to null. |

The Prisma migration is generated from the schema. Apply it with `npm run db:migrate` using the migration-owner URL. Do not edit an applied migration; create a new migration for later schema changes.

## PostgreSQL Roles

Use three separate roles. Passwords must be generated and provisioned outside this repository.

- `balancevault_owner`: login role that owns the database/schema and runs migrations. The bootstrap CLI also connects as this role because it is the only application operation permitted to assign the `ADMIN` role.
- `balancevault_runtime`: `NOLOGIN` privilege group with runtime table access.
- `balancevault_app`: runtime login, member of `balancevault_runtime`; it must not inherit the owner role, `CREATEROLE`, or superuser privileges.

Create the database as its owner and provision roles through an administrator-controlled channel. For example, with password placeholders replaced only in a secure SQL session:

```sql
CREATE ROLE balancevault_owner LOGIN PASSWORD '<managed-secret>';
CREATE ROLE balancevault_runtime NOLOGIN;
CREATE ROLE balancevault_app LOGIN PASSWORD '<managed-secret>';
GRANT balancevault_runtime TO balancevault_app;
CREATE DATABASE balancevault OWNER balancevault_owner;
```

Set `MIGRATION_DATABASE_URL` to the owner login and `DATABASE_URL` to `balancevault_app`. Apply migrations as owner, then run `prisma/roles.sql` as a database administrator. That script grants runtime `SELECT`, constrained user insert/update columns (excluding role), onboarding insert/update, and audit insert/select. It asserts the role cannot update roles or modify/delete audit records. Reapply the grants after migrations that add tables or columns.

The runtime role does not receive table deletion, audit update/delete, or role-update privileges. The application uses soft deactivation rather than deleting users. Database owners and superusers remain trusted operators and can alter data or grants; these privileges are not claimed to be immutable against a database owner.

## Financial Schema
The financial schema is added by `prisma/migrations/20261111000000_financial_ledger/migration.sql`.
| Table | Purpose and constraints |
| --- | --- |
| `accounts` | Customer-owned accounts with unique account numbers, currency, status, and non-negative balance constraints. |
| `transfers` | Records transfer requests, sender and receiver accounts, positive amounts, currency, status, and idempotency keys. |
| `ledger_entries` | Double-entry accounting records containing account, DEBIT/CREDIT type, positive amount, currency, and timestamp. |
### Transfer Integrity
The database migration defines `public.execute_account_transfer(...)` as a `SECURITY DEFINER` function with a restricted search path. It:
- Validates the active user, sender ownership, account status, currency compatibility, and positive transfer amount.
- Uses an idempotency key and request hash to prevent duplicate execution and reject reuse with different request data.
- Locks both accounts in a consistent order before changing balances.
- Checks available balance during the debit operation to prevent overdrafts.
- Creates one DEBIT and one CREDIT ledger entry and marks the transfer completed.
- Writes a corresponding audit event within the transaction.
A deferred constraint trigger validates completed transfers at transaction commit: each must have exactly two matching ledger entries, one debit and one credit, for the correct accounts, amount, and currency.
A separate trigger prevents updates and deletes on ledger entries. The application runtime role is not granted direct balance updates or direct transfer creation privileges; transfer execution is performed through the database function.
The migration also defines `public.create_customer_account(...)`, which validates the administrator, customer, and approved onboarding state before creating an account and recording an audit event.

## Transactions

Transfer execution and customer account creation, including their audit events, are performed within database transactions. Registration plus its audit event, onboarding changes plus their audit events, admin changes plus their audit events, and first-admin creation plus its audit event are transactional. First-admin initialization also takes a PostgreSQL transaction-scoped advisory lock to serialize concurrent bootstrap invocations.

## Integration Checks

Set `TEST_OWNER_DATABASE_URL` and `TEST_RUNTIME_DATABASE_URL` to a migrated, dedicated test database with `prisma/roles.sql` applied. `test/integration/database-permissions.test.js` checks the bootstrap role and verifies that the runtime connection cannot update roles or mutate audit rows. It issues denied statements with `WHERE FALSE`; no application records are modified.
