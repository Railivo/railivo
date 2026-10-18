# 0002: Authentication and sessions

Date: 2026-10-13 · Status: accepted

## Decision

- Users belong to a **tenant**. Email and phone are unique within a tenant, not globally, so a white-label partner's customers are separate from Railivo's.
- A user can hold **several roles** (e.g. agent and leaseholder).
- Passwords are hashed with **Argon2id**. Logins for unknown emails take the same time as wrong passwords, and both get the same error message.
- The API issues a **15-minute access token** (signed JWT) and a **30-day refresh token** (random; only its SHA-256 hash is stored).
- **Refresh tokens rotate**: each use ends the old session and starts a new one. If a retired token is used again more than 10 seconds later, it was probably stolen, so all of that user's sessions are ended and the event is audited.
- The **web app keeps tokens in httpOnly cookies** and calls the API from its server. Mobile apps will send the access token as a Bearer header.
- Login is rate-limited to 5 attempts per minute per visitor IP. The web server forwards the visitor's IP with a shared secret (`PROXY_SHARED_SECRET`); the API trusts it only when the secret matches.
- **Per-account lockout:** after 10 failed logins within 15 minutes (counted since the last successful login), the account refuses logins for the rest of that window, whatever IP the attempts come from. Trade-off: someone who knows an admin's email could lock that account temporarily. That's acceptable at this stage, and admin 2FA (go-live, milestone 5) will reduce it.
- Logins, failures, logouts and token-theft detections are written to the audit log.

## Follow-ups (tracked, not yet done)

- **Milestone 3:** admin screen to manage staff and agent users and their roles.
- **Milestones 6–7:** phone number + OTP login for customers and partners.
- **Milestone 5 (go-live):** two-factor authentication for admin accounts.
