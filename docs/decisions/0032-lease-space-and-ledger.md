# 0032: Lease space and the leaseholder ledger

Date: 2026-11-13. Status: accepted.

## Context

Naad books train space through leaseholders. A load records its leaseholder and the leaseholder's Money Receipt (MR) amount, but nothing told the office which leases still had room on a day, or how much each leaseholder was owed (blueprint, phase 2: "lease calendar and leaseholder ledger"). The plan keeps leases as reference records: the agent still confirms space when a load is booked (section 5.9). So this is a view of what is booked, not a reservation system.

## Decision

- **A load can name its lease.** The load form offers the leases of every leaseholder. Picking a lease is enough: the API sets the leaseholder from it, and refuses a lease that belongs to a different leaseholder than the one chosen.
- **Lease space** (Operations → Lease space, `GET /leases/calendar`, loads: View). For each lease valid in a 14-day window, it shows the chargeable weight of the non-cancelled bilties on non-cancelled loads using that lease, counted on the load's departure date (else the day the load was made, in India time).
  - The share of the lease's capacity is green with room left, amber at 80% or more, and red when over capacity.
  - Days outside the lease dates are greyed.
  - Branch-limited people count their branches' loads only.
- **The leaseholder ledger.** A lease load with an MR amount posts an automatic journal: Lease charges (a new system expense ledger) debit, the leaseholder's ledger credit, dated on the departure date. It follows edits to the MR amount and is reversed when the load is cancelled, like every other automatic voucher (postings source `LOAD_LEASE`). Paying the leaseholder is an ordinary payment voucher to their ledger.

## Consequences

- When an agent pays the leaseholder on Naad's behalf, the payment goes against the agent's ledger rather than the leaseholder's. Splitting the two is left to the accountant until the Partner app lets leaseholders confirm receipts.
- Capacity is a guide, not a block: an over-capacity day is shown in red but the load is still allowed, because the agent may have confirmed extra space.
