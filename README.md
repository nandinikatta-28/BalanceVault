# BalanceVault

BalanceVault is a full-stack account management application with a React frontend and an Express.js backend.

## Technology Stack

**Frontend**
- React
- Vite
- JavaScript

**Backend**
- Node.js
- Express.js
- Prisma ORM
- PostgreSQL
- Redis
- JWT authentication

## Project Structure

```text
BalanceVault/
├── backend/
│   ├── prisma/
│   ├── src/
│   ├── test/
│   ├── test-utils/
│   └── README.md
├── frontend/
│   ├── src/
│   └── README.md
├── .gitignore
└── README.md
```

## Main Components

- Account registration and authentication
- User onboarding
- Administrative functionality
- Audit access
- API endpoints and health checks
- Database schema and migrations
- Rate limiting and security middleware

## Setup

1. Clone the repository.
2. Install backend and frontend dependencies.
3. Configure environment variables using the provided `.env.example` files.
4. Set up PostgreSQL and Redis.
5. Apply the Prisma database migrations.
6. Start the backend and frontend applications.

Refer to `backend/README.md` and `frontend/README.md` for detailed setup instructions.

## Testing

The backend includes automated unit and integration tests.

**Verification status:** 20 tests passed in the reported test run. PostgreSQL and Redis integration tests were not executed because the required services were unavailable during that run.

## Security

- Environment files and secrets are excluded from Git.
- Example environment files are provided for configuration.
- This project is an academic/hiring challenge implementation and should not be treated as a production financial service without further security review.

## Repository

https://github.com/nandinikatta-28/BalanceVault
