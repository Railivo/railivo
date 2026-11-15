# 0058: Expected arrival, and telling customers when a train is late

Date: 2026-11-15. Status: accepted.

## Context

The plan (5.7) asks for the customer's estimate to be updated when a train is missed or late. Railivo had no arrival estimate at all. Customers tracking a parcel saw the status, but not when to expect it.

## Decision

- **A load has an expected arrival date** (`Load.expectedArrivalDate`). It is optional and typed with the train details, and it can't be before departure. "Missed the train?" (decision 0057) takes the new train's expected arrival too. Left empty there, the old estimate is cleared, because it belonged to the old train.
- **Customers see it** as "Expected by" on public tracking and the portal shipment page. It shows only while the bilty is on its way (added to load, handed to rail, in transit). Once the bilty arrives it disappears. The rule is written once, in `expectedArrivalFor` in `packages/shared`.
- **Train running late?** on the load page, for a load that is loaded or in transit (Loads: Edit), takes the new expected arrival and the reason.
  - The load gets the new date.
  - Each bilty on the train gets a "Running late" history step with the old date, the new one and the reason. Statuses don't change.
  - The change is audited as `load.late`.
  - The sender and the receiver get a new message, **Train running late**, with the reason and the new date (`{arrival}`), when messages are on.
- A load still being prepared can't be "late". If it didn't go, it missed its train.
