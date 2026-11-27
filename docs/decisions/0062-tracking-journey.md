# 0062: A clearer tracking page

Date: 2026-11-27. Status: accepted.

## Context

The owner shared another logistics company's tracking page as an example worth learning from. Railivo's tracking listed the status changes and little else. A customer couldn't see at a glance how far the parcel had got, what was still to come, or what to pay on delivery.

## Decision

- **Header card:**
  - the bilty number and where it is now;
  - a bar from origin to destination showing how far along it is;
  - tiles for booked date, expected arrival (decision 0058), packages, train and payment.
- **Journey:** four steps (booked, on the train, at destination, delivered). Steps already reached show their time, the current step is ringed, and steps still to come are hollow. The destination step says "Ready for collection" or "Out for delivery" when that is where it is. The rule is written once, as `trackingJourney` in `packages/shared`.
- **Problems are explained:** a bilty that is on hold, returning, damaged or lost shows how far it got and a plain note on what that means for the customer.
- **Payment:** for To Pay bilties, the amount still to pay on delivery is shown, so the receiver knows what to bring. It is the only money tracking shows, and only to someone with the bilty number and the sender's or receiver's mobile. Paid and billed bilties just say so.
- **Sharing:**
  - "Share on WhatsApp" sends a link with the bilty number only.
  - Opening the link fills in the bilty number, and the mobile number is still needed. So the link never carries personal data, and a forwarded link shows nothing by itself.
- **Call the company** button when the company's phone is set.

## Not in this change

- Raising a complaint from the tracking page without logging in (next).
- One-time-password login for customers (needs the SMS provider).
- Door delivery through partner companies (needs their APIs and contracts).
