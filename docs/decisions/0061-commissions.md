# 0061: Commission rules, earned on delivery

Date: 2026-11-15. Status: accepted (owner's decisions: rules differ per tenant, agent, company and user; all four ways of working it out; earned on delivery).

## Context

Milestone 9 lists agent and staff earnings. Every company that uses Railivo pays commission differently, and within a company it differs by agent, by staff member and by customer. So it can't be one rule in code.

## Decision

- **Each company sets its own rules** in Settings → Commissions (settings: Edit; changes are audited). A rule says:
  - **Who earns:** the agent at the loading station, the agent at the destination, or the staff member who booked the bilty. It can name one agent or one staff member, or cover all of them.
  - **For which customer:** every customer, or only bilties billed to one named customer.
  - **How much**, one of four ways: a percent of freight, an amount per kg of chargeable weight, an amount per package, or a fixed amount per bilty.
- **The most specific rule wins**, one rule per earner per bilty. A rule naming the person beats a rule for all. Between those, a rule naming the customer beats one for every customer. Between two equally specific rules, the newer wins. The rule is `pickCommissionRule` in `packages/shared`, used by the API.
- **Earned on delivery.** When a bilty is delivered, in the same transaction, Railivo records what each earner gets (`Commission`): the rule's name, the rate in words and the amount. The agents are the ones on the bilty's load, so a bilty that never went on a load earns no agent commission.
- **What was earned never changes.** Editing or stopping a rule applies to bilties delivered afterwards. Rules are stopped, not deleted.
- **Commission is on freight only**, not on extra charges or GST.
- **Seeing it:** the report **Commissions earned** (Reports → Agents and leaseholders) lists every commission for a period with the total, and exports like any report.

## Not in this change

- Paying commissions out and posting them to the accounts book. Today the report is the basis for paying.
- Commission for leaseholders, and for agents on bilties that don't travel on a load.
- Taking a commission back when a delivered bilty is later returned or credited.
