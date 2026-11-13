# 0030: Customer rate cards

Date: 2026-11-13. Status: accepted.

## Context

Business customers book on agreed rates. Railivo already has quotations with a rate per route that the customer accepts, and a bilty could use one when opened from it. A clerk had to remember which customers had quotes and open the right one; otherwise the rate master's price applied (blueprint, "Booking and bilty": customer rate cards).

## Decision

- **An accepted quotation is the customer's rate card.** No new record type. A quotation already has the customer, mode, routes, rates, minimums and validity, prints and shares, and is audited.
- **Found by itself while booking.** For a new bilty, the form asks `GET /quotations/agreed-rate` for the billed party (consignor for Paid, consignee for To Pay, the chosen party for TBB) on the bilty's mode, route and date. The answer is the newest accepted quotation valid that day with a line for that route: stations for rail, cities for road and air.
  - A match applies the agreed rate with the existing "Agreed in quotation …" note, and sets the rate basis to the quote's.
  - The clerk can still switch to the rate master.
  - A quotation the bilty was opened from, or one an edited bilty already uses, comes first.
- **The API stays the authority.** Saving checks the quotation line as before: accepted, still valid, same route, mode and basis (`rateForBilty`). Branch-limited users only find their branches' quotations.
- **The answer is wrapped** (`{ rate }`), so "no agreed rate" is a value rather than an empty response.

## Consequences

- To give a customer fixed rates, quote them and mark the quotation accepted. Renewal is a new quotation with new dates; the newest valid one wins.
- A floor price, where rates below the master need a manager's approval, comes with the approvals work.
