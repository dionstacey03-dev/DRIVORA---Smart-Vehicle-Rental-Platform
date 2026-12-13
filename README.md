# DRIVORA — Smart Vehicle Rental Platform

DRIVORA is a vehicle-rental platform project designed around a Sri Lankan fleet and rental workflow. The repository contains a React frontend, server/API code, Prisma data model and deployment configuration for Neon PostgreSQL and Vercel.

> **Deployment status:** The repository includes deployment instructions, but this does not mean production infrastructure has been provisioned. Confirm Neon, Vercel Blob, Gemini and Vercel environment resources before deploying. Payment confirmation is intentionally unavailable until a verified payment-provider callback is integrated.

## Main capabilities

- Vehicle fleet and rental-hub data.
- Availability and booking workflows.
- Server-authoritative pricing quotes.
- Customer authentication and session handling.
- Administrative workflows and bootstrap protection.
- Prisma ORM with PostgreSQL/Neon.
- Vercel Blob integration for fleet assets and private customer documents.
- Gemini integration for the AI concierge, when configured.

## Technology

- React, TypeScript and Vite.
- Hono API/serverless handlers.
- Prisma ORM and Neon Serverless PostgreSQL.
- Vercel Functions and Vercel Blob.
- Zod validation.
- Node.js test runner through `tsx`.

## Repository layout

- `src/` — frontend and shared application code.
- `api/` — Vercel API entry point.
- `server.ts` — local server entry point.
- `prisma/` — Prisma schema, migrations and seed data.
- `tests/` — automated tests.
- `DEPLOYMENT_GUIDE.md` — Neon, Prisma, Blob and Vercel deployment instructions.
- `walkthrough.md` — implementation walkthrough.
- `.env.example` — environment-variable template.

## Requirements

- Node.js compatible with the versions declared in `package.json`.
- npm or Bun.
- Neon PostgreSQL for persistent database workflows.
- Vercel Blob for configured document/image storage.
- Gemini API key for AI features.

## Local setup

```bash
npm install
```

Copy `.env.example` to `.env` and configure the required local values. At minimum, review `DATABASE_URL`, `DIRECT_URL`, `AUTHENTICATION_SECRET`, `ADMIN_BOOTSTRAP_SECRET`, `APP_URL`, and optional integration credentials. Keep secrets private.

Generate Prisma Client:

```bash
npm run db:generate
```

Run the local server:

```bash
npm run dev
```

## Verification

Run the repository's declared automated tests:

```bash
npm test
```

Run static TypeScript checking:

```bash
npm run lint
```

Create the production frontend build:

```bash
npm run build
```

The build generates Prisma Client before building the Vite frontend. Apply database migrations deliberately to the intended database; do not run production migrations against an unverified target.

## Database commands

```bash
npm run db:generate
npm run db:migrate:dev
npm run db:migrate:deploy
npm run db:seed
npm run db:studio
```

Use `db:migrate:dev` only with a development database. Use `db:migrate:deploy` for an explicitly selected deployment database after reviewing migrations. Seed only an environment intended for sample data.

## Deployment

Follow [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for Neon PostgreSQL provisioning, Prisma migrations, Vercel Blob configuration, server-side environment variables, Vercel deployment and post-deployment API/booking-concurrency checks.

## Security and production limitations

- Keep database URLs, Gemini keys, authentication secrets and Blob tokens server-side.
- Never expose private KYC/document storage through public URLs.
- Keep payment confirmation disabled until a real provider callback is verified and authenticated.
- Protect admin bootstrap and ensure it can only be claimed once.
- Verify session revocation, booking overlap constraints and authorization under integration tests.
- Use separate development, preview and production credentials/databases.
- Do not commit populated environment files or customer documents.

## License

No license is currently declared. All rights are reserved by the repository owner unless a license is added.
