# 0016: Loading charges and loading agent payments

Date: 2026-10-20 · Status: accepted

## Context

The Ahmedabad loading agent pays for local cartage (e.g. to Sabarmati), labour, railway freight and sometimes leases. They bill Naad weekly or monthly. This is money Naad owes the agent, the opposite of To Pay, which agents owe Naad (plan section 5.5a, items 6–7).

## Decision

- **A charge belongs to one load or one dispatch, and to the loading agent who is owed it.** It has a type, an amount, a date and a note. The types are a company setting (`CompanyProfile.loadingChargeTypes`), defaulting to local cartage, labour/hamali, railway freight, lease charge and other.
- **Approval.** Charges from the agent area, or from office staff without *Loading agent payments: Edit*, start as *waiting for approval*. Someone who can approve has their own entries approved at once. Only approved charges count as owed. A charge can be rejected with a reason, but not once anything has been paid on it.
- **Agents charge only for their own work:** loads they are the loading agent for, loads at their hubs' stations, and dispatches to their hubs.
- **Payments** to the agent settle approved charges oldest first (`allocateOldestFirst`). The split is kept per charge (`LoadingPaymentAllocation`, `paidPaise`), and a payment can't exceed what is owed. Cancelling a payment, with a reason and Full access, makes its charges owed again.
- **Statements are computed, not stored.** A statement shows what was owed at the start of the period, then approved charges and payments in the period with a running balance, and what is owed at the end. It also gives totals by type and lists charges still waiting for approval. Each agent has a billing cycle (`Agent.loadingBillingCycle`: weekly Monday–Sunday, or monthly), which picks the default period. A printable version goes to the agent.
- **Never netted against To Pay.** Agent balances (To Pay) and loading agents (charges) are separate pages and calculations.
- **New permission area *Loading agent payments*:** View (statements, balances), Edit (approve, pay), Full (cancel a payment). Standard roles get Operations: View and Accounts: Full; existing roles are filled in automatically.
- **Super admins.** Permissions travel in the access token, so a token made before a new area existed lacks it until the next refresh (at most 15 minutes). The API now treats super admins as having full access whatever the token says.
- **Follow-up:** a standard task rule, "Approve loading charges" (Accounts), links to the agent's page. There is a "Loading charges" report by period and agent.

## Follow-ups

- Margin reports can subtract loading charges per load (milestone 9 settlements).
