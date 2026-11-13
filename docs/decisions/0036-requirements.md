# 0036: Requirements, the office's first inbox

Date: 2026-11-13. Status: accepted.

## Context

The owner's rule (2026-11-13): the operator is the first to know about any requirement, including public bookings. The office then assigns it to a particular leaseholder or agent. Until now a request lived in someone's phone or notebook until it became a bilty. Public booking (phase 3) needs a place where every request lands before anyone outside the office sees it.

## Decision

- **A requirement record** (`Requirement`), numbered `<tenant>/REQ/<fy>/0001`, holds:
  - how it came in: counter, phone, WhatsApp, website or partner;
  - the office that handles it (it can be "not decided");
  - route and mode, goods (packages, rough weight, what it is) and a wanted-by date;
  - the customer (a mobile or an email is required);
  - pickup with its address, and notes.
- **Statuses**, defined once in `packages/shared` (`REQUIREMENT_TRANSITIONS`) and enforced in the API:
  - **New** → **Assigned** (to a leaseholder or agent; assigning again moves it to someone else) → **Booked** (a bilty was made from it).
  - New or Assigned → **Declined**, with a reason. Declined can be **reopened** to New.
  - "Take back" returns an Assigned one to New. Booked is final.
  - Every move is a conditional update and is audited (`requirement.*`).
- **Assigning shares only what the office chooses.** The assignee gets a private, expiring link (share kind `REQUIREMENT`) showing the route, date, goods, pickup yes/no and the office's note.
  - The customer's name, mobile and pickup address are added only when the office ticks "Show them the customer". It is on by default for an agent doing a pickup and off otherwise.
  - The link works only while the requirement is assigned. Once booked, declined or taken back, it stops.
- **Booking.** "Create bilty" opens a new bilty filled from the requirement: branch, mode, route, customer, packages, weight and goods. Saving it books the requirement in the same transaction, once only. A bilty can't be made from a declined or already booked requirement.
- **Tasks.** Two default rules:
  - "New requirements": unassigned, due in 1 hour, high priority, Ops.
  - "Requirements not booked": assigned for a day without a bilty, due in 4 hours, Ops.
  - Both escalate like any rule task and appear in the morning digest.
- **Who:** bilties: View sees requirements and bilties: Edit handles them. Branch-limited people see their branches' requirements and those not yet routed.

## Consequences

- Public booking (phase 3) and the partner apps create requirements with source Website or Partner. They land in the same queue and nothing reaches a leaseholder or agent until the office assigns it.
- A leaseholder or agent can't accept or refuse in the system yet; they reply by phone or WhatsApp, and the office records it by booking, moving or declining. Accepting on the link, or in the Partner app (M7), comes later.
