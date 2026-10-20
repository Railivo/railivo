# Railivo

Online railway parcel booking for India. **`docs/PLAN.md` is the source of truth** for workflows, statuses, pricing and milestones. Read the relevant section before building a feature. If behaviour changes, update the plan in the same change. Architectural choices and their reasons live in `docs/decisions/`.

## Layout

```
apps/api       NestJS API. All business rules. The only code that touches the database.
apps/web       Next.js website, customer portal and admin panel. Calls the API from the server only.
               src/app/admin/<area>/  page.tsx + actions.ts (server actions) + *-form.tsx (client)
               src/components/        shared UI (ui.tsx, form.tsx, brand.tsx: logo, opening and loading animations); src/lib/ api, admin, forms, session
               src/app/admin/nav-config.ts  sections (top bar) and their pages (left dock), filtered by permission
               src/proxy.ts           renews admin sessions before pages and form actions run
               src/app/print/         printable pages (bilty: four A4 copies; load manifest; hub dispatch list), outside the admin layout
               src/app/admin/reports/ report pages built from the shared catalogue; files come from the API
               src/app/agent/         agent area (phone-first): bilties, hub (loading agents), loads, deliveries, My To Pay
               src/app/account/       change password
               src/app/track/         public tracking (bilty number + mobile)
               src/app/s/, src/app/f/  shared links (private, expiring) and local-storage file links
packages/shared  Types, zod schemas, roles, money helpers. Used by every app; logic is written once here.
tools/dev-db   Local PostgreSQL for development (no install needed).
docs/          Plan and decision records.
```

Planned, created when their milestone starts: `apps/mobile` (customer app, M8), `apps/partner` (Partner app, M7), `packages/api-client`, `packages/ui`.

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
- **Statuses and transitions** are defined once in `packages/shared` and enforced in the API. No code sets a status the plan doesn't allow. Change a bilty's status only through `ShipmentEventsService.transition` (inside the same transaction), which records the history; never write `bilty.status` directly.
- **Audit important actions** with `AuditService.record` (logins, status changes, money, permission changes). Audit rows are never updated or deleted.
- **Validation** uses zod schemas in `packages/shared`, applied in the API with `ZodValidationPipe`. The web reuses the same schema.
- **Auth.** Every API route needs a valid access token unless marked `@Public()`. `@Roles(...)` picks the area (admin panel or agent area); `@Can('bilties:EDIT')` checks the permission (docs/PLAN.md 9b, decision 0009). Every new route gets a `@Can`. In the web app, tokens live only in httpOnly cookies; browser code never sees them.
- **Who sees what.** Admin pages call `requireAdminUser()`, agent pages `requireAgentUser()`; both send anyone else to their own area. Each admin area has a `layout.tsx` calling `requirePermission(...)`; hide buttons with `userCan(...)` / `can(user.permissions, ...)`. Agent data is filtered by the agent's stations, and branch-limited users' data with `branchScope(user.branchIds)`, **in the API**, never only in the page.
- **Migrations.** Never edit a migration that has been committed. Add a new one.
- **Tests** are required for business rules (pricing, statuses, money, permissions). API tests run against a real test database (`TEST_DATABASE_URL`), never the dev database.
- **NestJS + TypeScript:** in constructors and decorated method parameters, import interfaces and types with `import { type X }`. Import injectable classes as values. Biome's `useImportType` is off in `apps/api` for this reason.
- **Next.js 16** has breaking changes from older versions. Check `apps/web/node_modules/next/dist/docs/` before using an unfamiliar API.
- **Explain actions.** Any button whose effect isn't obvious from its label gets a `hint` (what it does and what changes, in plain words); new dock pages get a `hint` in nav-config. See decision 0012.
- **Admin forms:** validate with the shared zod schema in the server action, call the API with `adminSend`, map failures with `errorState` (it re-throws Next.js redirects), then `redirect()` outside the `try`. Money is typed in rupees and converted with `rupeesToPaise`.
- **Custom fields** (Settings → Custom fields) are checked only by `CustomFieldsService.apply` in the API, inside the same transaction as the record. Each record type stores its values in a `customFields` JSON column: money in paise, weight in grams, formula results as calculated. Forms render `CustomFieldsInput` and detail pages `CustomFieldValues`. Formulas and conditions run only in the safe calculator in `packages/shared/src/formula.ts`, never `eval`.
- **Hubs** (docs/PLAN.md 5.5a): a bilty sent to a hub keeps its status and carries `hubDispatchId`; hub steps are bilty events with a `label` (`ShipmentEventsService.recordStep`). Whether a bilty can go on a load is decided only by `LoadsService.loadableAt`; a dispatch's status only by `HubsService.refreshStatus`, which must run after bilties are loaded or unloaded.
- **Files** (photos, later documents) go only through `StorageService` (decision 0018): private, shown through short-lived links, never public URLs, never deleted (removal is marked and audited). Check the file's bytes, not its name. Tests use the local driver in a temp folder.
- **Weights are integer grams.** Use `kgToGrams` and `calculateFreight` from `packages/shared`.
- **GST and bilty totals** come only from `calculateGst` / `calculateBiltyTotals` in `packages/shared`. The web form uses the same functions for its live preview; the API recalculates and is the authority. A bilty stores its numbers; never recalculate an issued bilty from current masters.
- **Settings are per tenant** (`CompanyProfile`, `Branch`, `ModeSetting`, `ChargeType`). Read them through `SettingsService.ensureDefaults` so a new tenant always has defaults. Anything that may differ between tenants belongs in settings, not code.
- **Real business data stays out of git** (rate charts, agent lists): it's imported through the admin panel. Tests use made-up values.
- **Local database is UTF-8.** `tools/dev-db` creates it that way; if an old WIN1252 database is detected it says how to recreate it.
- **Secrets** go in `.env` files (git-ignored). Never commit them, log them, or put them in URLs.

## Workflow

One branch and one pull request per change. CI (lint, typecheck, test, build) must pass before merging to `main`. Each milestone ends with the owner reviewing it on staging.
