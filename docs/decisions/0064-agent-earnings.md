# 0064: Agents see their own commissions

Date: 2026-11-27. Status: accepted.

## Context

Commissions are earned when a bilty is delivered (decision 0061), but only the office could see them, in a report. Agents had to ask the office what they had earned.

## Decision

- The agent area has **Earnings**:
  - the month's total, and each bilty with its delivery time, the agent's role on it (loading or destination) and the rate;
  - arrows to move between months;
  - the last 12 months' totals.
- **Months are calendar months in India time,** so a delivery late in the evening of the 31st counts in that month.
- **An agent sees only their own commissions,** found through the agent their login is linked to. The page uses the same access as their To Pay page (deliveries: View). Office logins can't open it.
- It is read-only. Payouts are still made and recorded outside Railivo; the report Commissions earned remains the office's view.
