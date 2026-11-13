# 0039: Booking from the customer portal

Date: 2026-11-13. Status: accepted.

## Context

The customer portal (decision 0038) showed a customer their bilties but not how to ask for a new one. The website's booking form (decision 0037) asks for the sender's name and mobile, which a signed-in customer shouldn't have to type, and which the office should take from its own customer record rather than trust from a form.

## Decision

- **Book** in the portal uses the same form as the website, minus the sender's name, mobile, email and the bot trap. One component picks its actions from a `variant` ("public" or "portal"). It doesn't receive them as props, because server actions passed as props from a server page break hydration.
- **`POST /portal/requests`** (portal roles, bilties: View, 10 a minute) creates a requirement with source **Customer portal**, linked to the customer record (`partyId`). The sender's name, mobile and email come from that record, and "created by" names the person who signed in. Like every request, it lands with the office as New with the "New requirements" task. Stations and the estimate come from `/portal/stations` and `/portal/quote`, the same service methods the website uses.
- **Requests** in the portal lists the customer's own requests: route, goods, status in plain words, and a link to the bilty once booked. Other customers' requests are never returned.
- The portal home shows how many requests the office is still confirming, and a **Book a parcel** button.
- The website and portal share one set of shipment fields and checks (`shipmentRequestFields`, `checkShipmentRequest`) and one form reader (`shipmentRequestFromForm`).

## Consequences

- A request booked by the office shows in the customer's Shipments through the bilty's party link. A requirement carries its customer record (`partyId`), so "Create bilty" fills the consignor already linked to it, and the office requirement page links to the customer.
- Saved pickup addresses and repeat bookings (like quick bilty, decision 0033) are natural next steps for the portal.
