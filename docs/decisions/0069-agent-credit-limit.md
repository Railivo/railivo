# 0069: An agent's credit limit on the To Pay cash they hold

Date: 2026-12-03. Status: accepted (owner asked for agent credit limits).

## Context

Agents collect To Pay money at the destination and send it to the office later (docs/PLAN.md 5.6). Nothing stopped an agent from holding more and more of the company's cash. Wallets (decision 0067) give each agent a balance held by the office.

## Decision

- **An agent's limit lives on their wallet.**
  - It is **how much To Pay cash they may hold beyond the money in their wallet**. So an agent who keeps a deposit with the office may hold more.
  - Empty means no limit, as before. Setting it needs Accounts: Full and is audited.
- **What counts as held:** what the agent collected and hasn't yet sent to the office, less their own service charge.
- **The check:** when an agent records a collection in their area, Railivo refuses it if it would take what they hold past their wallet plus their limit. The message says what they hold and their limit, and asks them to send money to the office first.
  - The check runs in the same transaction as the collection.
  - Once their money reaches the office (a remittance) or the office adds to their wallet, they can collect again.
- **The office isn't stopped.** It can still record a collection on the agent's behalf, because by then the cash is with the agent either way, and the record should show it.
- **Where it shows:** the agent's wallet page, for the office and for the agent, shows the To Pay cash held and how much more can be collected, or "Limit reached: send money to the office".

## Not in this change

- Blocking an agent's other work (loading, receiving) when over the limit.
- A message to the agent or the office when the limit is near.
