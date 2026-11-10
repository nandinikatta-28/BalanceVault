# Threat Model

## Scope and Assets

The backend stores authentication credentials, account-holder onboarding data, role assignments, and audit events. It does not hold balances or move money. PostgreSQL, Redis, environment secrets, and administrator accounts are security-critical dependencies.

## Threats and Controls

| Threat | Controls | Residual risk |
| --- | --- | --- |
| Password theft or credential stuffing | Argon2id hashes, generic login errors, strict password length, Redis-backed IP rate limits, short-lived bearer tokens. | No MFA, breached-password screening, device risk analysis, or refresh-token rotation is implemented. |
| Public administrator escalation | Registration schema rejects extra fields; no admin-registration API; bootstrap requires owner-role privileges and is idempotent; runtime DB grants exclude role writes. | Compromise of the owner credentials or a database superuser can create administrators. |
| Cross-account access / IDOR | Self-service onboarding queries derive `userId` from a verified token; admin routes require a live DB-backed `ADMIN` role. | Administrative account compromise exposes onboarding data. |
| Stolen or stale token | HS256 verification with issuer/audience/expiry checks; role and active state are reloaded from PostgreSQL on every protected request; 15-minute lifetime. | There is no refresh, session registry, or explicit token revocation list. Deactivation blocks the next request. |
| Audit event tampering | Audit writes share transactions with covered actions; app exposes only admin reads; runtime DB role cannot update/delete audit rows. | Trusted database owners/superusers can change grants or data. External immutable log shipping is not implemented. |
| PII/password/token leakage | Password hashes are excluded from responses; request bodies and tokens are not logged; audit metadata is allowlisted by callers and excludes submitted PII; internal error responses are generic. | Database backups, host logs, and infrastructure telemetry need separate access controls and retention policies. |
| SQL injection | Prisma parameterized queries; no user-controlled raw SQL in request handlers; input schemas reject unknown fields. | Database and ORM dependencies still require regular updates and review. |
| PostgreSQL/Redis outage | Readiness checks both dependencies; structured error middleware; Redis-backed limits fail closed instead of silently switching to process-local state. | API requests requiring Redis can return 500 until service recovery; no circuit breaker or automatic in-memory fallback is provided. |

## Operational Requirements

Keep database owner/bootstrap credentials and JWT secrets in a managed secret store. Restrict PostgreSQL network access, encrypt backups, retain Redis availability for rate limiting, rotate secrets through a planned deployment, monitor readiness, and restrict access to logs and audit data. Apply dependency updates and run both unit and service-backed integration tests before deployment.

This threat model is scoped to the challenge backend and is not a production financial-services security assessment.