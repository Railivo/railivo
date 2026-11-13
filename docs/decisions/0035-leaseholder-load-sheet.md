# 0035: Load details for the leaseholder

Date: 2026-11-13. Status: accepted.

## Context

The owner's rule (2026-11-13): the operator is the first to know about every requirement, including public bookings. The office then assigns the work to a particular leaseholder or agent, and **leaseholders should get the relevant load details as soon as we have them**. Until now the only way to send a load was "Send to agent", which shares the manifest and every LR. That includes consignors, consignees, freight and To Pay, which are the operator's customers and margin.

## Decision

- **A separate link kind for leaseholders** (`LEASE_LOAD`). On a lease load with a leaseholder, **Send to leaseholder** makes a private, expiring link (decision 0013's share links: hashed token, 7/30/90 days, withdrawable, view count). It goes by WhatsApp or email to the leaseholder's contact.
- **What the leaseholder sees:**
  - the load number and status;
  - route, train, departure date and the lease's compartment;
  - PWB and MR (their own money receipt);
  - each bilty's number, destination, packages, weight and goods (packing and contents), with totals;
  - load photos.
- **What they never see:** consignor or consignee names and numbers, freight, charges or To Pay. The API builds the sheet from its own query, so nothing customer-related is in the response at all, not just hidden on the page.
- **Rules:** only for lease loads with a leaseholder (otherwise refused), sharing needs loads: View within the user's branches, and a cancelled load's link stops working. The link always shows the load as it is now, so a train number or MR added later reaches the leaseholder through the same link.

## Consequences

- When public booking arrives (phase 3), the same pattern applies: a booking lands with the office first, and the office assigns it. Leaseholders and agents get only what is assigned to them.
- A leaseholder login (Partner app, M7) will show the same sheet for all their loads; until then, links are the channel.
