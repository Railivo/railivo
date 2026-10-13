# Railivo

Online railway parcel booking for India. **`docs/PLAN.md` is the source of truth** for workflows, statuses, pricing and milestones. Read the relevant section before building a feature. If behaviour changes, update the plan in the same change. Architectural choices and their reasons live in `docs/decisions/`.

## Layout

```
apps/api       NestJS API. All business rules. The only code that touches the database.
apps/web       Next.js website, customer portal and admin panel. Calls the API from the server only.
packages/shared  Types, zod schemas, roles, money helpers. Used by every app; logic is written once here.
tools/dev-db   Local PostgreSQL for development (no install needed).
docs/          Plan and decision records.
```

Planned, created when their milestone starts: `apps/mobile` (customer app, M6), `apps/partner` (Partner app, M3), `packages/api-client`, `packages/ui`.

## Commands (run from the repo root)

| Command | What it does |
|---|---|
| `pnpm install` | Install everything |
| `pnpm dev` | Start local database, API (:4000) and web (:3000) |
| `pnpm db:start` | Start only the local database (:54329) |
| `pnpm db:migrate` | Create and apply a migration after editing `apps/api/prisma/schema.prisma` |
| `pnpm db:seed` | Create the Railivo tenant and first super admin |
| `pnpm lint` / `pnpm format` | Check / fix style (Biome) |
| `pnpm typecheck`, `pnpm test`, `pnpm build` | What CI runs on every pull request |

First-time setup: copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`, fill in secrets, then `pnpm db:start`, `pnpm db:migrate`, `pnpm db:seed`.

On this Windows machine, a shell opened before Node/Git were installed may not have them on PATH. Refresh it with `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`.

## Rules

- **Tenant scoping.** Every business table has `tenantId`. Every query on tenant-owned data filters by the caller's `tenantId` from `@CurrentUser()`. Never take a tenant ID from the request body for authorisation.
- **Money is integer paise.** Never floats, never rupees in storage. Use helpers in `packages/shared/src/money.ts`.
- **Statuses and transitions** are defined once in `packages/shared` and enforced in the API. No code sets a status the plan doesn't allow.
- **Audit important actions** with `AuditService.record` (logins, status changes, money, permission changes). Audit rows are never updated or deleted.
- **Validation** uses zod schemas in `packages/shared`, applied in the API with `ZodValidationPipe`. The web reuses the same schema.
- **Auth.** Every API route needs a valid access token unless marked `@Public()`. Restrict with `@Roles(...)`. In the web app, tokens live only in httpOnly cookies; browser code never sees them.
- **Migrations.** Never edit a migration that has been committed. Add a new one.
- **Tests** are required for business rules (pricing, statuses, money, permissions). API tests run against a real test database (`TEST_DATABASE_URL`), never the dev database.
- **NestJS + TypeScript:** in constructors and decorated method parameters, import interfaces and types with `import { type X }`. Import injectable classes as values. Biome's `useImportType` is off in `apps/api` for this reason.
- **Next.js 16** has breaking changes from older versions. Check `apps/web/node_modules/next/dist/docs/` before using an unfamiliar API.
- **Secrets** go in `.env` files (git-ignored). Never commit them, log them, or put them in URLs.

## Workflow

One branch and one pull request per change. CI (lint, typecheck, test, build) must pass before merging to `main`. Each milestone ends with the owner reviewing it on staging.
