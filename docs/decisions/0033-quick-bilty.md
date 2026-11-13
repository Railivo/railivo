# 0033: Quick bilty

Date: 2026-11-13. Status: accepted.

## Context

Most counter bookings repeat a known customer and route. The full bilty form is thorough but slow for that (blueprint, "Booking and bilty": quick bilty, "one screen, keyboard first"). "New bilty like this" already copies an earlier bilty safely: no number, no dates, no money received, and the rate is checked again.

## Decision

- **Find the last booking.** Bilties → Quick bilty has one box for the consignor's mobile or GSTIN.
  - A mobile is read however it is typed (+91, a leading 0, spaces); a GSTIN must pass the check digit.
  - The API (`POST /bilties/quick-lookup`, bilties: Edit) returns the latest bilty from that consignor, not cancelled, within the user's branches.
  - The number goes in the request body, never in a URL. The page it opens carries only the bilty id.
- **Reuse the full form, not a second one.** The bilty opens as "New bilty like this" in quick mode, so GST, totals, the floor check (decision 0031), custom fields and form layouts all behave exactly as in a normal booking.
  - The cursor starts on packages, the usual thing that changes.
  - Enter in any box saves, and the button reads "Create and print".
- **Print and go again.** Saving opens the bilty print, which starts the print dialog by itself. Its back link reads "Next quick bilty".
- **No earlier booking:** the page says so and offers the full bilty.

## Consequences

- The match is on the bilty's consignor mobile or GSTIN, not the party record. A customer whose number changed is found under the new number from their next booking on.
- Choosing among several recent routes for the same customer (for example, a picker of their last five bookings) can follow if the counter asks for it.
