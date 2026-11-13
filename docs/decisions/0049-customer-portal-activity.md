# 0049: The office sees a customer's portal activity

Date: 2026-11-13. Status: accepted.

## Context

A customer on the phone says "the request I sent this morning" or "pick up from our godown". Office staff couldn't see what the customer had done in their portal without searching the requirements.

## Decision

- The customer's page in the office shows, when there is something:
  - **Requests from their portal:** the latest eight, each linking to the requirement, with route, time and status.
  - **Their saved pickup places:** name, address, pincode and contact.
- `GET /parties/:id/requests` (bilties: View) applies the user's branch limits like the Requirements list. `GET /parties/:id/addresses` (customers: View) is read-only: only the customer edits their places, from their portal.

## Consequences

- Offering a customer's saved places in the office's own forms (Create bilty, New requirement) is a natural next step.
