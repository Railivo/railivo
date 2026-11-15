# 0057: A load that missed its train moves to another

Date: 2026-11-15. Status: accepted.

## Context

The plan (5.7) lists "missed train or delay: re-assign to the next available lease and update the customer's estimate". Until now the office could only edit the load's train number. That left no record that the train was missed, and nobody told the customer.

## Decision

- The load page has **Missed the train?** while the load is being prepared or is loaded but not yet in transit, and has a train number and bilties. The office enters the new train number, name (optional), departure date and the reason (Loads: Edit).
- **What changes:** the load moves to the new train and date, and every bilty on it carries the new train number. The bilties keep their status. Each one's history gets a "Missed train" step with the old train, the new one and the reason. It is audited as `load.train_missed`.
- **Customers:** a new message step, **Missed the train, moved to another**. It goes to the sender and the receiver by default and gives the reason, the new train and the date. The date comes from a new `{departure}` placeholder. It is queued in the same transaction, and only goes out when messages are on.
- **The lease is not changed here.** If the next train runs on another lease, the office edits the load. The leaseholder's link always shows the load as it is now.
- **Once the load is in transit, it cannot be moved.** A delay after departure is a different matter (a revised arrival estimate), which is still to come.
