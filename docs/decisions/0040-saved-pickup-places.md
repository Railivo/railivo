# 0040: Saved pickup places

Date: 2026-11-13. Status: accepted.

## Context

Business customers pick up from the same few places: a shop, a godown, a factory gate. Typing the address and pincode for every booking is slow and invites mistakes. Delhivery One keeps these as "My facilities".

## Decision

- **A customer's address book** (`PartyAddress`): a name for the place, the address, pincode, and an optional contact person and mobile. It belongs to the customer record (removed with it), up to 20 places.
- **Portal → Saved places** (`/portal/addresses`): add and remove. `GET/POST/DELETE /portal/addresses` (portal roles), always limited to the signed-in customer's own record, so one customer can neither see nor remove another's.
- **Booking a pickup in the portal** offers a "Saved place" choice. Picking one fills the pickup address (with the contact, if any) and pincode, which stay editable for this booking. "Somewhere else" leaves them free to type.
- A booking keeps its own copy of the address, so removing or changing a saved place never alters past requests or bilties.

## Consequences

- The office doesn't manage these yet; a customer's places could be shown on their page and offered in "Create bilty" later.
- Saving a new place straight from the booking form ("save this address") is a small follow-up.
