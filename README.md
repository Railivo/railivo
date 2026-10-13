# Railivo

Online railway parcel booking for India. Customers book a shipment, choose doorstep pickup or self-drop at a Railivo warehouse, and Railivo moves it by rail through its leaseholder and agent network.

- **Plan and workflows:** [docs/PLAN.md](docs/PLAN.md)
- **Decisions:** [docs/decisions](docs/decisions)
- **Conventions and commands:** [CLAUDE.md](CLAUDE.md)

## Run it locally

Needs Node.js 24 and pnpm (`npm install -g pnpm`).

```bash
pnpm install
```

First time only: copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`, fill in `JWT_SECRET` and `SEED_ADMIN_PASSWORD`, then:

```bash
pnpm db:start
```

In a second terminal:

```bash
pnpm db:migrate
pnpm db:seed
```

After that, one command starts everything (database, API on :4000, website on :3000):

```bash
pnpm dev
```

Open http://localhost:3000/login and sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `apps/api/.env`.
