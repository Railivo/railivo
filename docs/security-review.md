# Security review (milestone 5, go-live)

First review: 2026-11-06. Repeat before go-live and after any change to sign-in, permissions, files or public pages.

## What was checked, and the result

| Area | How it was checked | Result |
|---|---|---|
| **Every API route needs sign-in and a permission** | A script listed every controller route with its `@Public`, `@Roles` and `@Can` decorators | Every non-public route needs a signed-in role. Routes without `@Can` are deliberate: own account (`/auth/me`, change password), reads every staff screen needs (company profile, branches, modes, charge types, custom field definitions), and reports, which check each report's own permission (export needs reports: Full) |
| **Public routes** | The same list | Only sign-in, refresh, logout, health, shared links (private expiring token, 30 a minute), tracking (bilty number and mobile, 10 a minute) and file links (short-lived signed token). Sign-in allows 5 tries a minute per address; an account locks for 15 minutes after 10 wrong passwords |
| **One company can't reach another's data** | Lookups by id alone; ids submitted in forms (stations, parties, charge types, leaseholders, agents, hubs, ledgers); existing cross-company tests (auth, masters, loading charges) | Lookups by id alone use ids from the signed-in user or from records already found inside the company. Submitted ids are checked against the company before use |
| **Sessions** | `lib/cookies.ts`, `lib/session.ts` | Tokens only in `httpOnly` cookies, `secure` in production, `sameSite=lax`; page scripts never see them. Refresh tokens are stored hashed and rotate |
| **Redirect after sign-in** | `safeNextPath` | Only paths on Railivo itself (`/…`, never `//…`), so no redirect to other sites |
| **SQL injection** | Search for raw SQL | No raw SQL in the application; Prisma parameterises every query. The only raw statement is the test database reset |
| **HTML injection (XSS)** | Search for `dangerouslySetInnerHTML` | Only QR codes generated on the server from Railivo's own data, and the opening animation's fixed script. React escapes everything else |
| **Security headers** | Response headers | API: `helmet`. Website: **none (fixed)**: now sends `frame-ancestors 'none'` and `X-Frame-Options: DENY` (no framing, against clickjacking), `form-action 'self'`, `base-uri 'self'`, `object-src 'none'`, `nosniff`, a strict referrer policy, camera for Railivo only, and HSTS in production |
| **Dependencies** | `pnpm audit --prod` | Next.js and two API packages had high/critical advisories, fixed in #46. **CI now runs the audit** and fails on high or critical. One moderate `uuid` advisory remains in the Excel library; it concerns an API that library doesn't use |
| **Secrets and personal data** | `.gitignore`, logs, stored values | `.env` files are never committed. Delivery codes are stored as keyed hashes and masked in the message log. Message logs print only the last four digits of a mobile. Audit rows are never changed or deleted |
| **Files** | `StorageService` (decision 0018) | Private storage, file type checked from the bytes, short-lived links, removal marked and audited, never deleted |

## Fixed in this review

- The website now sends security headers (above).
- CI fails on high or critical dependency advisories.

## Before go-live (needs decisions or accounts)

1. **Two-step sign-in for admin staff.** The plan (section 10) calls for email, password and a second factor for admins. It is not built yet; it should be before real data goes in.
2. **Hosting set-up** (milestone 5):
   - secrets in the host's secret store;
   - HTTPS only;
   - `TRUST_PROXY=1`;
   - a long random `PROXY_SHARED_SECRET` shared by web and API, so rate limits see real visitor addresses;
   - `CORS_ORIGINS` set to the website's exact address;
   - `JWT_SECRET` unique per environment.
3. **Backups:** daily database backups kept off the server, and one test restore before go-live.
4. **Rate limits are kept in each API process's memory.** That is fine for one API server. Running several needs a shared store (e.g. Redis).
5. **Monitoring:** alerts on repeated failed sign-ins (`auth.login_failed`), errors and the server being down.
6. Optional: an outside penetration test once staging matches production.
