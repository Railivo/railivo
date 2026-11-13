# 0037: Online booking requests

Date: 2026-11-13. Status: accepted.

## Context

Milestone 6 is online booking. The owner's rule (2026-11-13) is that the operator is the first to know about every requirement and assigns it. Delhivery One, which the owner uses, lets a business create an order with a live shipping charge, and gives the LR when it is manifested. Railivo can't yet take payment online (no gateway) or promise space on a train (leases are confirmed by the agent). So the first step of online booking is a request, not a confirmed booking.

## Decision

- **Book a railway parcel** (`/book`, public, no login) is one page in four steps:
  1. **Where:** from and to stations, picked from the company's active stations, and a wanted-by date.
  2. **Handing it over:** "I'll drop it at the station" or "Pick it up from me" (address and pincode).
  3. **What you're sending:** packages, total weight, what it is, and value (the e-way bill limit is noted).
  4. **Who:** the sender's name and mobile, the receiver, an optional email and notes, and confirming the goods aren't prohibited.
- **A live estimate** from the rate master: the same `calculateFreight` the office uses, with the minimum charge. It shows as "≈ ₹…, plus GST, confirmed when we call" in a slim bar that follows the page. Routes without a rate say the office will quote.
- **Sending it creates a requirement** (decision 0036) with source Website, status New and no user. It lands with the office, gets the "New requirements" task, and nobody outside the office sees it until it is assigned.
  - The customer gets a request number and a page explaining the next steps.
  - **Check a request** (`/book/status`) shows its route and status in plain words, and the bilty number once booked. It needs the number and the mobile the customer booked with; a wrong pair gives the same "not found" answer and reveals nothing.
- **Protection:** each public route is rate-limited per client (bookings 5 a minute, estimates and stations 30, status 10). A hidden field catches form-filling bots. The mobile goes in request bodies, never in URLs. Stations must be the company's active ones.
- **Requirements gain** pickup pincode, receiver name and mobile, and declared value, for website and office requests alike. "Create bilty" fills the consignee and declared value from them.

## Consequences

- When a payment gateway is connected, a request can be paid at the estimate and confirmed in one go. Until then the office calls, confirms and books.
- Pincode-based serviceability and pickup slots (plan 5.1 and 5.2) come with the driver flow in the Partner app.
- Business customers logging in to see all their requests and bilties in one place (like Delhivery One's home) is the next step: a customer portal on the same requirements and bilties.
