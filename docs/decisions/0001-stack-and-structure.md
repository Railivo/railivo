# 0001: Stack and repository structure

Date: 2026-10-13 · Status: accepted

## Decision

- **One TypeScript monorepo** with pnpm workspaces and Turborepo.
- **API:** NestJS 12 on Node 24, PostgreSQL 17, Prisma 7 (with the `pg` driver adapter).
- **Web:** Next.js 16 (App Router) with Tailwind CSS 4.
- **Mobile (later):** Expo / React Native: one customer app, one role-based Partner app.
- **Shared logic** in `packages/shared`, compiled to CommonJS so both NestJS and Next.js can use it.
- **Biome** for lint and format (one fast tool instead of ESLint + Prettier). **Vitest** for tests.
- **TypeScript 6**, not 7. TypeScript 7 (the native rewrite) came out recently; we'll move once NestJS and Next.js officially support it.
- **Prisma 7**, not 8, because 8 is still a release candidate.

## Changes from the plan

`docs/PLAN.md` listed a separate `packages/db`. The database schema lives in `apps/api/prisma` instead, because the API is the only code allowed to touch the database. `packages/api-client` and `packages/ui` will be created when the first app needs them (M2 / M3).

## Why

The project is built by one owner with Claude, so a single codebase with shared types and rules reduces the number of places a mistake can hide. The last Railivo attempt failed partly from unclear structure; a fixed layout with documented conventions (`CLAUDE.md`) addresses that.
