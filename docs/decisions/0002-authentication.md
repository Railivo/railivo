# 0002: Authentication and sessions

Date: 2026-10-13 · Status: accepted

## Decision

- Users belong to a **tenant**. Email and phone are unique within a tenant, not globally, so a white-label partner's customers are separate from Railivo's.
- A user can hold **several roles** (e.g. agent and leaseholder).
- Passwords are hashed with **Argon2id**. Logins for unknown emails take the same time as wrong passwords, and both get the same error message.
- The API issues a **15-minute access token** (signed JWT) and a **30-day refresh token** (random; only its SHA-256 hash is stored).
- **Refresh tokens rotate**: each use ends the old session and starts a new one. If a retired token is used again more than 10 seconds later, it was probably stolen, so all of that user's sessions are ended and the event is audited.
- The **web app keeps tokens in httpOnly cookies** and calls the API from its server. Mobile apps will send the access token as a Bearer header.
- Login is rate-limited (5 attempts per minute per IP). Logins, failures, logouts and token-theft detections are written to the audit log.

## Follow-ups (tracked, not yet done)

- **Before staging:** pass the visitor's real IP from the web server to the API in a way that can't be faked, and also rate-limit per account. Today every login through the website counts against the web server's IP.
- **M2/M3:** phone number + OTP login for customers and partners.
- **M7:** two-factor authentication for admin accounts; admin screen to manage users and roles.
