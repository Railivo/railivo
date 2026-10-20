# 0010: Delivery, To Pay collections and agent remittances

Date: 2026-10-20 · Status: accepted

## Decision

- **Collections are their own records** (`Collection`), one per payment: amount, mode, reference, date, who took it (office or agent) and, for agents, the service charge and what they owe (amount − charge). The bilty keeps a running `collectedPaise` updated in the same transaction, so lists and reports don't add up payments each time. Outstanding = bilty balance − collected.
- **Payments are never edited.** A mistake is cancelled with a reason (full access to deliveries) and entered again. A payment that is part of a remittance can't be cancelled until the remittance is.
- **Remittances settle the collections ticked for them**, recorded as allocations (`RemittanceAllocation`), with a running `Collection.remittedPaise`. Normally the money must equal what is still owed on the ticked collections. **Part payments** (owner, 2026-10-20): someone with the "Agent part payments" permission (`agentPartPayments:FULL`, given to Admin by default) can accept less, with a note; it settles the oldest collections first and the rest stays on the agent's balance. An agent's balance is what they owe less what has been settled.
- **New permission areas** reach existing companies' standard roles automatically, at that role's default; areas a company has already set are never changed.
- **To Pay must be fully collected before delivery.** The exception is an office override (full access to deliveries, never an agent) with a reason; the bilty is flagged `deliveredWithBalanceDue` and stays on the "To Pay due" list.
- **Proof of delivery is a station setting** (`Station.podRequired`): receiver name and mobile. Photos and signatures come with the Partner app (M7).
- **OTP delivery** (plan 5.6) arrives with notifications (M4). Until then deliveries are confirmed by the receiver's name and mobile, as the plan says.
- **Agents** deliver and record collections only for bilties coming to their stations, and always as their own collection; the office can record a collection on an agent's behalf (choosing the agent, or the destination's only agent).
- All delivery and money actions go through the status rules and are audited.

## Follow-ups

- Day book, To Pay and agent reports with Excel export (3E).
- Choosing and connecting a train-tracking provider (still open).
