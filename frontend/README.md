# BalanceVault Frontend

React/Vite account portal for the existing BalanceVault backend. It uses only routes documented in `../backend/API.md`; there are no mock responses or frontend-only account mutations.

## Run

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Vite listens on `http://localhost:5173`. Its development proxy forwards `/api` and `/health` to `http://localhost:3000`, avoiding a CORS dependency the current backend does not provide. Set `VITE_API_BASE_URL` only when the deployment serves the API from the same origin or provides its own proxy.

## Screens

- Account-holder or administrator sign in; standard-user registration.
- Account overview and onboarding save, submit, and review status.
- Administrator overview, paginated users and status controls, submitted-onboarding review, and read-only audit log.

## Backend Integration Status

Auth and protected views require the backend API. Session restore calls `GET /api/auth/me`; account onboarding uses `/api/onboarding/me`; administration calls the existing `/api/admin` endpoints. A database authentication failure can therefore block login/session restore even while the frontend itself runs. The UI displays the API error and does not fabricate a successful session or data.

There is no API for changing user roles, creating administrators from the portal, editing a submitted onboarding record, or modifying audit events, so the UI does not offer those actions. First-admin bootstrap remains an operator CLI task documented by the backend.

## Build

```powershell
npm run build
```