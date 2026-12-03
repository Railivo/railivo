# 0068: Paying bilties from a customer's wallet

Date: 2026-12-03. Status: accepted.

## Context

Wallets hold money for agents and customers (decision 0067). A customer's wallet is meant to pay for their bilties.

## Decision

- **Which bilties:** a bilty can be paid from the wallet of the saved customer it is billed to (the consignor for Paid, the consignee for To Pay, or whoever is chosen for TBB). A walk-in customer has no wallet.
- **How much:** paying takes what is due on the bilty, or a smaller amount if given, from the wallet. It must stay within the credit allowed, and the check happens in the same statement as the change.
- **Where:**
  - The office pays from the bilty page (Deliveries: Edit), in a box under Delivery and payments.
  - The customer pays from their portal shipment page.
  - Both show what the wallet can still spend. The button is turned off, with a reason, when that isn't enough.
- **What it does:**
  - The bilty counts the amount as received, so it can be delivered, and its bill's status updates.
  - The wallet gets a "Paid for a bilty" entry linked to the bilty.
  - No money receipt and no voucher are made. The bilty's sale and the money added already sit on the same customer ledger, so the books are right as they are.
  - It is audited, noting whether the office or the customer paid.
- **Undo** (Deliveries: Full, with a reason): the money goes back to the wallet, the bilty is due again, and the entry stays on record as cancelled.

## Not in this change

- Paying automatically from the wallet when a bilty is booked.
- Paying a whole bill (several bilties) from the wallet in one step.
