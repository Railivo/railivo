# 0007: Staff and agent accounts

Date: 2026-10-19 · Status: accepted

## Decision

- **One login page for everyone.** After login, each person goes to their area: the admin panel (super admin, admin, operations), the **agent area** (agent, station staff), or "set your password".
- **Agent logins are linked to an agent record** (`User.agentId`). An agent login only sees bilties leaving from or arriving at that agent's stations; the API filters this, not the page. A bilty can be both "sending" and "arriving" for an agent who works both ends.
- **Admins create accounts with a temporary password**, which the person must replace at first login (`mustChangePassword`). Until then every page sends them to the password page. Changing a password ends all other sessions and starts a fresh one.
- **Guard rails:** only super admins can create, change or reset super admin accounts; nobody can deactivate themselves or remove their own admin access; there must always be an active super admin. Changing someone's roles, agent link or active status, or resetting their password, logs them out everywhere so the change applies at once (access tokens otherwise last up to 15 minutes).
- Roles that can be given now: super admin, admin, operations, agent, station staff. Customer and business roles come with online booking.
- Every account change is audited, never including passwords.

## Follow-ups

- Two-factor authentication for admin accounts (go-live, milestone 5).
- Phone + OTP login for agents once SMS/WhatsApp is connected (milestone 4).
