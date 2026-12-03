# 0071: Office tasks for wallets in credit and agents at their limit

Date: 2026-12-03. Status: accepted.

## Context

Wallets can go below zero within the credit allowed (decisions 0067, 0068), and agents can reach their To Pay limit (decision 0069). Nobody was reminded about either.

## Decision

Two standard task rules (docs/PLAN.md 9c), assigned to Admin by default and editable like any other. Each task links to the wallet page and closes by itself once resolved.

- **Wallets in credit:** a customer wallet below zero for more than three days. The task amount is how far below zero it is, so a minimum amount can be set to ignore small sums. It closes when money brings the wallet back to zero or above.
- **Agents at their limit:** an agent with a To Pay credit limit who has no room left (high priority). It closes when they send money in or the office adds to their wallet.

Existing companies get both rules automatically, like other new standard rules.
