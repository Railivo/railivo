# 0059: Credit limits for TBB customers

Date: 2026-11-15. Status: accepted.

## Context

Milestone 9 lists credit limits for business clients. Any credit (TBB) customer could run up any amount on TBB bilties, and nothing warned the office.

## Decision

- **A credit customer can have a credit limit** (Masters → Customers, typed in rupees, stored in paise as `Party.creditLimitPaise`). Leaving it empty means no limit. It is cleared if they stop being a credit customer.
- **What counts:** what they owe on their other TBB bilties billed to them (balance less what has been collected), plus this bilty's balance. Paid and To Pay bilties don't count. Cancelled bilties don't count.
- **Over the limit, the bilty is not refused.** It is booked, but **held for a manager's approval**: a second approval kind, *Over the credit limit*, through the same approvals as freight below the floor (decision 0031).
  - Approving it releases the bilty. The person who asked can't decide, and deciding needs Bilties: Full.
  - Rejecting it keeps the bilty held until the amount or payment type is changed, or it is cancelled.
  - The approval covers the bilty up to the amount approved. Editing it again asks only if it grows. Bringing it back within the limit withdraws the request and releases it.
- **Both kinds together:** a bilty can wait for both a price and a credit approval. It is released only when neither is waiting or rejected.
- The approval task now reads "Approve or reject the hold on …", because it covers both kinds.
- **Why hold instead of refuse:** the office keeps booking at the counter, and a manager decides, as with low prices. The goods don't move while the bilty is held, because a held bilty can't go on a load.
