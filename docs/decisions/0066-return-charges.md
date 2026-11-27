# 0066: Charges for returning a bilty to origin

Date: 2026-11-27. Status: accepted.

## Context

The plan (5.7) says an undeliverable parcel returns to the sender "with charges". Marking a bilty returned (decision 0054) only changed its status. Any charge for bringing it back had to be made separately as a debit note.

## Decision

- **"Mark returned" can carry return charges.** The office enters the amount before GST and an optional note.
- **The charges are issued as a debit note on the bilty, in the same step.** GST is at the bilty's rate and tax type, the note goes to whoever the bilty is billed to, and it posts to the accounts like any debit note (decision 0019). Its reason reads "Return to origin charges", followed by the note. If the note can't be made, the bilty is not marked returned.
- **Who:** marking it returned still needs Bilties: Edit. Adding charges also needs Deliveries: Edit, the same access as making any credit or debit note. Without it, the field doesn't show and the API refuses charges.
- **Audit:** the audit entry for the return records the debit note's number and the charge.
- **Where charges go:** they only go with "Mark returned", once the goods are actually back, not with "Send back to origin".

## Not in this change

- A default return charge from settings (e.g. the same as the forward freight). The office types it each time.
- Billing the charge to someone other than the bilty's billed party.
