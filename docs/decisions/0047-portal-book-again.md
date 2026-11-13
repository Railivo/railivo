# 0047: Book again from the portal

Date: 2026-11-13. Status: accepted.

## Context

Business customers send the same goods on the same route to the same receiver again and again. Retyping the booking form each time is the portal's version of the counter problem that quick bilty solved (decision 0033).

## Decision

- Each request in **Portal → Requests** has **Book again**. It opens the booking form (`/portal/book?again=<request>`) filled with:
  - stations, packages, weight, goods and value;
  - pickup or drop, with the pickup address and pincode;
  - the receiver.

  Everything stays editable, and the live estimate shows straight away.
- `GET /portal/requests/:id/again` returns those details, only for the customer's own requests (another customer's is "not found"). A wrong or foreign id simply opens an empty form.
- Sending it is an ordinary portal request: a new requirement for the office (decision 0039). Nothing is copied from the old request's assignment or status.

## Consequences

- Book again from a delivered shipment (a bilty) could follow, mapping its stations and receiver the same way.
