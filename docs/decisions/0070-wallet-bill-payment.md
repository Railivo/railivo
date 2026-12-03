# 0070: Paying a whole bill from the wallet

Date: 2026-12-03. Status: accepted.

## Context

Business and credit customers are billed for many bilties at once (decision 0046). Paying each bilty from the wallet (decision 0068) one by one is slow.

## Decision

- **The bill page** (office, Deliveries: Edit) **and the customer's bill in their portal** have "Pay from wallet". It pays everything still due on the bill from the bill customer's wallet, within their credit.
- **All or nothing:** if the wallet can't cover the whole amount, nothing is paid and the reason is shown.
- **One wallet entry per bilty,** noted "Bill <number>". So a single bilty's payment can still be undone from its bilty page (Deliveries: Full), and the bill goes back to part paid.
- **What it changes:** the bilties count the amounts as received, and the bill's status becomes paid. It is audited once for the bill. There is no voucher, for the same reason as decision 0068.
