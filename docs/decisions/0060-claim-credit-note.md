# 0060: Settling a claim issues a credit note with GST

Date: 2026-11-15. Status: accepted (owner's decision: credit notes and GST should be there).

## Context

Settling a claim (decision 0051) only recorded the amount. The office then had to make a credit note separately in Accounts, and could forget, so the customer's balance and the books didn't show the settlement.

## Decision

- **Settling a claim issues a credit note on its bilty**, in the same step. If the credit note can't be made, the claim is not settled.
- **The settled amount includes GST.** The credit note's total equals the settled amount. Its taxable value and GST are worked back from that total at the bilty's own GST rate and tax type, the way every note on that bilty is taxed (`noteTaxableForTotal` in `packages/shared`).
- **What the credit note does** is what any credit note does: it lowers what the customer owes on the bilty, updates the bill's status, posts to the accounts book, and prints from Accounts → Notes. The claim shows its number, to the office and to the customer.
- **The limit:** a credit note can be at most what was charged on the bilty (less earlier credit notes). A claim for more than that, such as the value of lost goods, is refused with that explanation. The office then either settles up to the limit with a credit note, or unticks the box and pays separately.
- **"Issue a credit note" is ticked by default** and can be unticked, for claims paid another way (an insurer, cash, a bank transfer).
- **Who:** settling needs Bilties: Full, as before. That person can therefore issue this one credit note without separate access to Accounts.
- **To confirm with the CA before real use:** whether compensation beyond the freight charged should carry GST at all. Today such amounts can't go on a credit note, so the question only arises for payments made outside Railivo.
