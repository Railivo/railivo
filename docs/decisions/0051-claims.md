# 0051: Claims for damage, shortage or loss

Date: 2026-11-15. Status: accepted.

## Context

docs/PLAN.md 5.7 lists damage, shortage or loss claims as an exception the product must handle. Delhivery One offers loss and damage claims to its customers. Railivo had nowhere to record a claim, so they lived in phone calls and WhatsApp.

## Decision

- A **claim** belongs to one bilty, has a kind (Damaged, Short, Lost), a description and an optional amount asked for, in paise. Claims are numbered per tenant and financial year: `<tenant>/CLM/<fy>/0001`.
- Statuses: Open → Being looked into → Settled (with the amount paid or credited, and how) or Rejected (with a reason). Settled and rejected are final. Transitions are defined once in `packages/shared/src/claims.ts`, and a close only succeeds from the status it was read in, so two people can't both close it.
- **Who:**
  - The customer raises one from the shipment page in their portal ("Report a problem"), only on their own bilties, with one open claim per shipment.
  - The office raises one from the bilty page; it belongs to the bilty's billed customer.
  - Bilties: View sees claims; Edit raises and looks into them; Full settles or rejects (the label now reads "Cancel, settle claims"). Office users see claims on bilties of their branches.
- **What the customer sees:** status, a plain message, the settled amount and how, or the rejection reason. Not the office's working note or staff names (`toPortalClaim`).
- Every raise, investigation and close is audited. The Claims menu item shows how many are open or being looked into.

## Consequences

- The Claims register (Reports → Operations) lists claims raised in a period with what was asked and settled.
- Claims left open more than three days become a task for an admin ("Open claims", editable under Task rules).
- Settling a claim records the decision only. The credit note or payment is made separately in Accounts; posting it automatically comes later.
- Photos on a claim: added in decision 0052.
