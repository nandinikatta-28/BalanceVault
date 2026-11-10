# API

All API routes use JSON. Protected routes require `Authorization: Bearer <accessToken>`. Access tokens expire after 15 minutes. The caller's active state and role are checked against PostgreSQL on every protected request.

## Health

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| GET | `/health/live` | Public | Process liveness; does not query dependencies. |
| GET | `/health/ready` | Public | Checks PostgreSQL and Redis; returns 503 if either is unavailable. |

## Authentication

| Method | Path | Access | Request / behavior |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public, rate limited | `{ "email", "password", "displayName" }`. Creates a `USER`, hashes the password with Argon2id, writes an audit event, and returns a bearer token. Unknown fields such as `role` are rejected. |
| POST | `/api/auth/login` | Public, rate limited | `{ "email", "password" }`. Returns a generic credential error for invalid credentials and audits successful login. |
| GET | `/api/auth/me` | Authenticated | Returns the current account; identity is taken from the verified token and database, not a request-supplied user ID. |

## Account Onboarding

| Method | Path | Access | Request / behavior |
| --- | --- | --- | --- |
| GET | `/api/onboarding/me` | Authenticated | Returns only the caller's onboarding record; 404 if none exists. |
| PUT | `/api/onboarding/me` | Authenticated | Saves a complete draft: `firstName`, `lastName`, `phone`, `dateOfBirth` (`YYYY-MM-DD`), `addressLine1`, optional `addressLine2`, `city`, `region`, `postalCode`, and two-letter `countryCode`. Extra fields are rejected. |
| POST | `/api/onboarding/me/submit` | Authenticated | Transitions the caller's `DRAFT` to `SUBMITTED`. Submitted records cannot be edited unless an administrator rejects them. |

Users cannot select or address another user's onboarding ID through these routes. A rejected record can be edited; saving it returns it to `DRAFT`, after which it can be submitted again.

## Administration

| Method | Path | Access | Request / behavior |
| --- | --- | --- | --- |
| POST | `/api/admin/login` | Public, rate limited | `{ "email", "password" }`. Issues a token only for an active `ADMIN`; other credentials receive the same generic 401. |
| GET | `/api/admin/users?limit=50&offset=0` | Admin | Paginated user list. `limit` is 1-100. |
| PATCH | `/api/admin/users/:userId/status` | Admin | `{ "isActive": true|false }`. Admins cannot disable their own account. Role changes are not exposed. |
| GET | `/api/admin/onboardings?status=SUBMITTED&limit=50&offset=0` | Admin | Paginated onboarding queue; status is optional. This endpoint exposes onboarding details only to administrators. |
| PATCH | `/api/admin/onboardings/:onboardingId/review` | Admin | `{ "decision": "APPROVED"|"REJECTED", "reviewNote": "..." }`. A rejection requires a note. Only `SUBMITTED` records can be reviewed. |
| GET | `/api/admin/audit-logs?limit=50&offset=0` | Admin | Paginated read-only audit events. There are no API routes to update or delete events. |

First-admin creation is deliberately not an API operation. See the bootstrap instructions in [README.md](README.md).

## Errors and Limits

Responses use `{ "error": "...", "requestId": "..." }`. Common statuses are 400 for invalid input, 401 for missing/invalid credentials, 403 for insufficient role, 404 for a missing resource, 409 for a conflicting state, 429 for rate limiting, and 500 for an internal or dependency failure. Internal errors do not include database details.

Requests under `/api` share a Redis-backed limit of 300 requests per 15 minutes per client IP. Registration and login routes have an additional limit of 10 per 15 minutes. A Redis store failure fails API requests closed with a structured 500; readiness will also fail.