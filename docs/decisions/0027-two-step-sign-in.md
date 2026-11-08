# 0027: Two-step sign-in

Date: 2026-11-08. Status: accepted.

## Context

The plan (section 10) calls for email, password and a second factor for admin staff, and the security review listed it as the first item before go-live. Railivo holds customers' data, money and tax records. A leaked password alone must not be enough to sign in.

## Decision

- **Authenticator apps (TOTP, RFC 6238).** Codes come from Google Authenticator, Microsoft Authenticator or similar: 6 digits, 30 seconds, HMAC-SHA1.
  - Written in `auth/totp.ts` with Node's crypto, no new dependency, and checked against the RFC's test vectors.
  - One step either side is accepted for clock drift.
  - A code is accepted once: the last step used is stored and compared atomically.
  - SMS codes were not chosen. They cost money per sign-in, depend on the messaging provider (not live yet), and SIM-swap attacks defeat them.
- **Secrets encrypted at rest.** AES-256-GCM, with a key derived from the server's `JWT_SECRET`. Changing `JWT_SECRET` therefore means everyone sets two-step sign-in up again; that is documented for operations. A secret counts only after a code from the app confirms it.
- **Recovery codes.** Eight one-time codes, shown once when set up, stored hashed, removed when used, audited.
- **Sign-in in two steps.** For someone with two-step sign-in, a right password returns a 5-minute challenge, not a session (`POST /auth/login` → `{ twoStepRequired, challenge }`). The session comes from `POST /auth/login/two-step` with the challenge and a code. The challenge is signed with the server secret, carries no permissions, and the API refuses it as an access token. Wrong codes count toward the same account lock as wrong passwords (10 in 15 minutes) and are rate-limited per address.
- **Company requirement, enforced by the API.** Settings → Users: "Admin staff must use two-step sign-in" (users: Full to change, audited). Admin-panel staff who haven't set it up get an access token marked setup-only (`tsu`). The API guard refuses every route except those marked `@TwoStepSetupAllowed` (me, change password, two-step setup), and the website sends them to Account → Two-step sign-in. Agents can turn it on for themselves.
- **Turning off and resets.** Someone can turn it off with their password and a code, unless their company requires it. Someone with users: Full can reset another person's two-step sign-in (lost phone and codes), never their own; that person's sessions end. Enabling ends all other sessions. Everything is audited.

## Consequences

- The requirement takes effect at each person's next token renewal (at most 15 minutes) or sign-in.
- Rotating `JWT_SECRET` needs a re-enrolment plan; a dedicated key can be split out later without changing stored formats beyond a one-off re-encryption.
