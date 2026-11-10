# AI Usage Record

This record covers the BalanceVault backend work in the 2026-11-10 coding session. GitHub Copilot was used to inspect the empty backend directory, propose the module layout, draft and revise implementation code, and create focused tests and documentation. The implementation was based on the requirements supplied in the user prompt; the official Snovasys statement itself was not present in the workspace and was not independently verified.

## Work and Verification

- Started with a standalone JavaScript/ESM Express project in `backend/`; no frontend files were created.
- Added the Prisma schema and initial PostgreSQL migration, authentication, onboarding, admin APIs, first-admin bootstrap, audit logging, rate limits, health checks, and documentation incrementally.
- Ran the focused test suite after each module. Final unit result for this session: 20 passed, 0 failed.
- Added optional PostgreSQL-role and real-Redis integration tests. They were skipped because no service URLs/services were available in the workspace.
- Resolved the reported high-severity `deepmerge-ts` advisory with a tested npm override; `npm audit` then reported zero vulnerabilities, and Prisma validation/client generation succeeded.

## Mistakes and Corrections

- The first `npm install` ran from the repository root and failed because `package.json` is inside `backend/`; reran from the backend directory.
- The initial shared error handler treated Zod validation failures as 500; the role-escalation test exposed it, and validation errors were changed to 400.
- The first onboarding ownership test stub omitted the standalone Prisma read method; completed the stub and reran the suite.
- The first admin bootstrap test expected a shorter message than the service emitted; aligned the assertion with the actual non-secret error.
- The initial rate-limit integration constructed Redis stores against test doubles without Redis commands and stacked two counters without configuring express-rate-limit's duplicate-count check. Added test injection, intentional stacked-counter configuration, and lazy Redis store creation; verified the unavailable-Redis request fails closed.
- Authentication initially translated database lookup failures into 401. A focused reliability test exposed the issue; JWT verification and database lookup error handling were separated so dependency failures return 500.

No human review or successful real PostgreSQL/Redis run is claimed here. The skipped integration checks still need to be run against dedicated test services before treating the database grants and Redis adapter as integration-verified.

## Frontend Follow-up

- On 2026-11-10, GitHub Copilot was asked to implement the existing empty `frontend/` directory without blocking on the unresolved PostgreSQL authentication issue.
- Inspected the backend API documentation and route handlers, then built a React/Vite SPA for standard-user registration/login, administrator login, account overview, onboarding, admin user management, onboarding review, and read-only audit access. The UI calls only the routes present in the backend.
- The backend does not configure CORS. The Vite development server now proxies `/api` and `/health` to port 3000, avoiding a frontend dependency on a new backend endpoint or CORS change. Production hosting still needs a same-origin reverse proxy or a separately configured backend CORS policy.
- Installed frontend dependencies; `npm audit` reported zero vulnerabilities. `npm run build` succeeded. The sign-in and registration states rendered in the browser at desktop and mobile widths. Authenticated API workflows remain unverified because backend database authentication/migration availability is unresolved.
- An initial frontend install task ran from the repository root and failed to locate `package.json`; it was corrected to change into `frontend/`, after which installation and build succeeded.
- No Git commit was created: the workspace has previously reported that `E:\BalanceVault` is not a Git repository. Initializing a repository or creating a nested repository was not done implicitly.