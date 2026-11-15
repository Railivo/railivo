# 0054: Exceptions list and actions

Date: 2026-11-15. Status: accepted.

## Context

docs/PLAN.md 5.7 asks for exceptions from the start: hold, undeliverable, return to sender, damage and loss. The statuses existed (ON_HOLD, RETURN_TO_ORIGIN, RETURNED, DAMAGED, LOST), but only price approvals used On hold, and the office had no way to set the others or see them in one place. Delhivery One shows exceptions (NDR) as their own list.

## Decision

- **Exceptions page** (Operations → Exceptions, Bilties: View). It is worked out from the data; nothing extra is stored. It has five tabs, each with a count:
  - **Delivery attempt failed:** at the destination after being brought back from Out for delivery.
  - **On hold**, **Returning to origin**, **Damaged** and **Lost**.
- Each row shows how long it has waited (since its last status change), the note given with that change, who made it, and the latest claim. Branch limits apply.
- **Actions on the bilty page** (Bilties: Edit). Each action is one status change through `ShipmentEventsService.transition`, with the reason in the bilty's history and an audit row (`bilty.hold`, `bilty.resume`, …). The actions are:
  - **Put on hold:** remembers where it was held from.
  - **Resume:** goes back there.
  - **Send back to origin** and **Mark returned**.
  - **Mark damaged** and **Mark lost**.
- **Reasons:** hold, return, damaged and lost need one.
- **Which actions are offered** is decided once, in `exceptionTarget` in `packages/shared/src/exceptions.ts`, on top of the status rules.
- **Guards:**
  - Hold is refused while the bilty is on a load being prepared (take it off the load first), so loads never carry a held bilty.
  - Resume is refused while a price approval is pending; approving resumes it as before.
  - **Mark lost** is final and needs Bilties: Full.

## Consequences

- Task rules "Bilties on hold" (over a day, approval holds excluded) and "Returns not completed" (five days) remind ops; failed delivery attempts are already covered by "Deliveries waiting".
- Return-to-origin charges and a revised estimate for the customer after a missed train come later.
- Customers already hear about these steps where notification events exist for the status.
