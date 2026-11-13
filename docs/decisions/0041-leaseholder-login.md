# 0041: Leaseholder login

Date: 2026-11-13. Status: accepted.

## Context

The owner's rule (2026-11-13): leaseholders should get the relevant load details as soon as they exist, and the office assigns work to them. Private links (decisions 0035 and 0036) do this one load or request at a time, sent by WhatsApp. A leaseholder working with the company every day needs one place to see everything given to them, without seeing anything else.

## Decision

- **A leaseholder login belongs to one leaseholder record.** `User.leaseholderId` links it, and its role is `LEASEHOLDER`.
  - Like customer logins (decision 0038), it has no office role. Its fixed permissions (`LEASEHOLDER_PERMISSIONS`: view loads) let office, agent and customer routes refuse it through the usual checks.
- **The office decides who can sign in.** The leaseholder's page has **Leaseholder logins**, the same card as Customer logins.
  - Listing needs masters: View. Adding, a new password, or switching off needs users: Edit.
  - Logins use the same temporary password (shown once), sessions ending on reset, and audit (`portal_user.*`).
- **The leaseholder's area** (`/leaseholder`, `GET /leaseholder-area/overview`):
  - **Work for you:** requests assigned to them now, as the requirement sheet. The customer is shown only where the office ticked "show the customer".
  - **Your loads:** lease loads on their leases from the last 30 days, as the lease sheet (train, date, compartment, PWB, MR, packages, weight, goods). Never customers, freight or To Pay.
  - **MR this month:** the total of their Money Receipts on this month's loads.
  - Both sheets are built by the same code as the private links, so a login never shows more than a link would. A switched-off leaseholder record closes the area.
- **One sign-in page** for everyone. Leaseholders are sent to `/leaseholder`, and the session renewal covers it.

## Consequences

- Leaseholders still can't accept or decline work in the system. They reply by phone; the office books, moves or takes it back. Accept and decline buttons are the next step.
- Agents keep their own agent area. A person who is both an agent and a leaseholder needs two logins until accounts can carry several areas.
- The Partner app (M7) will use the same endpoint for leaseholders.
