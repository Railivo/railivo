# 0038: Customer portal

Date: 2026-11-13. Status: accepted.

## Context

Business customers ring the office to ask where their parcels are and what they owe. Delhivery One gives its B2B customers one login with a home screen of shipments by stage. The plan has a "customer and business portal" (section 4, roles Customer and Business client). Railivo already had two areas, office and agent, each with its own login rules.

## Decision

- **A portal login belongs to one customer record.** `User.partyId` links it, and its role is Business client (`BUSINESS_USER`).
  - Such a login has no office role. Its permissions are fixed (`PORTAL_PERMISSIONS`: view bilties), so office and agent routes refuse it through the usual `@Roles` and `@Can` checks.
  - The portal API (`/portal/*`, `@Roles(...PORTAL_ROLES)`, `@Can('bilties:VIEW')`) reads the customer from the login on every call. It returns only bilties where that customer is the consignor or consignee, never cancelled ones.
- **The office decides who can sign in.** On the customer's page, Customer logins lists them; staff who can see customers see it. Adding a login, making a new password or switching one off needs users: Edit, because a login is access.
  - A new login gets a 12-character temporary password from letters and digits that can't be misread. It is shown once to the office and never stored in plain text.
  - The customer chooses their own password at first sign-in.
  - A new password or switching off ends their sessions. Every change is audited (`portal_user.*`).
  - Only portal logins can be managed this way, never staff or agents.
- **What the customer sees** (`/portal`):
  - **Stage tiles:** Booked, On the train, At destination, Delivered (last 30 days) and Needs attention (on hold, returned, damaged, lost). Each tile opens the list at that stage.
  - **What they owe** on bilties billed to them.
  - **A shipments list:** sent and received, with the other party, goods, payment type and anything due.
  - **Each shipment's journey:** status changes with times. Internal hub steps are left out, as on public tracking.
- **One sign-in page** for staff, agents and customers. Each is sent to their own area (`homePathFor`), and the session renewal covers `/portal`.
- `Requirement.partyId` is added now, for requests made from the portal (next step).

## Consequences

- Next: booking from the portal (a requirement with the customer filled in, source Portal), their open requests, and invoices and receipts to download.
- A customer with several branches or GSTINs is several customer records today; one login across them comes with business accounts.
