# 0031: Approvals

Date: 2026-11-13. Status: accepted.

## Context

Some steps should not go ahead on one person's word. The first one Naad named is a discount: a clerk typing a fixed freight well below the rate master (blueprint, "Booking and bilty": approval below the floor). Approvals are part of the workflow engine (blueprint, "Workflow and task engine").

## Decision

- **A general approval request** (`ApprovalRequest`). It holds a kind, the record it is about, the details the approver needs, a status (waiting, approved, rejected, no longer needed), who asked, and who decided, when and why. The first kind is `BELOW_FLOOR`; later kinds reuse the same table, page and rules.
- **The floor is a company setting** (Settings → Company, off when empty). A fixed rail freight more than N% below what the rate master would charge for the same weight needs approval. Shared `belowFloor` decides, so the bilty form warns before saving with the same rule the API applies. Agreed quotation rates are exempt: they were approved when the quote was accepted.
- **Booked, but held.** Saving such a bilty succeeds; it then moves to On hold (a status the plan already allows), so loads refuse it, and a request is raised. All of this happens in the save's transaction. A held bilty can be edited:
  - priced back within the floor, the waiting request is withdrawn and the bilty is released;
  - still too low, a waiting request is updated, or a new one is raised after a rejection.
- **Maker-checker.** Deciding needs bilties: Full, and never by the person who asked.
  - Approving releases the bilty to the status it was held from.
  - Rejecting needs a reason and keeps it held until the price is put right or the bilty is cancelled.
  - A conditional update makes sure each request is decided once, and every request and decision is audited.
- **Where people see it:** Overview → Approvals (waiting and decided), a banner with the request on the held bilty, and the warning in the form.

## Consequences

- New kinds of approval (credit notes above an amount, delivery without the code, cancelling a bilty after loading) follow the same pattern: raise a request where the step happens, hold the record, release or reject.
- Approvers aren't told by message yet. *Added 2026-11-13:* a waiting request opens a task through the "Price approvals" task rule (trigger `APPROVAL_WAITING`, Admin role, due in 2 hours, high priority). It escalates like any rule task and closes once the request is decided or withdrawn. A daily digest by message comes later.
