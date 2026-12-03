# 0067: Wallets for agents and customers

Date: 2026-12-03. Status: accepted (owner asked for agent credit limits and a wallet system for agents and the companies that use Railivo).

## Context

Agents and business customers settle with the office all the time: deposits, advances, To Pay cash. There was no single place that said how much of theirs the office holds, or how far they may go into credit.

## Decision

- **One wallet per agent and per customer,** opened from Money → Wallets or made on the first money added.
- **What a wallet holds:**
  - a **balance**, which moves only with an entry, in the same transaction;
  - the **credit allowed**, meaning how far below zero it may go.
  - What can be spent is the balance plus the credit allowed.
- **Entries:** money added (top-up), money given back, and (from the next change) payments for bilties.
  - Entries are never edited. A mistaken one is cancelled with a reason, stays on record, and its effect is undone.
  - Giving money back can't take the wallet below zero, because credit is for bilties, not cash out.
  - A top-up that has already been spent beyond the credit allowed can't be cancelled.
  - Every check on the balance happens inside the same database statement that changes it, so two people at once can't overdraw a wallet.
- **Accounts:** money added is a receipt, debiting cash or bank and crediting the agent's or customer's own ledger, where it shows as held for them. Money given back is the opposite payment. A cancelled entry's voucher is reversed. Paying a bilty from the wallet will need no voucher, because the bilty's sale is already on the same ledger.
- **Who:** seeing wallets needs Accounts: View. Adding and giving back money needs Accounts: Edit. Setting credit and cancelling need Accounts: Full. All of it is audited.
- **Agents and customers see their own wallet** (agent area → Wallet, portal → Wallet), read-only.

## Next

- Paying bilties from a customer's wallet, within their credit (decision 0068).
- An agent's credit limit on the To Pay cash they hold, counting their wallet (decision 0069).
