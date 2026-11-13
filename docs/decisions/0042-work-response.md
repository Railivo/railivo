# 0042: Leaseholders accept or give back work

Date: 2026-11-13. Status: accepted.

## Context

With a leaseholder login (decision 0041), a leaseholder sees the work assigned to them but still had to phone the office to say yes or no. The office couldn't tell from Railivo whether anyone had taken a request, and one turned down by phone stayed "Assigned" until someone remembered to take it back.

## Decision

- **Accept** (leaseholder area, `POST /leaseholder-area/work/:id/respond` with `accept: true`, optional note):
  - The request stays assigned to them, marked **accepted** with the time.
  - The office's requirement page shows "Accepted …" instead of "Waiting for their answer".
- **Can't take it** (`accept: false`, a reason is required):
  - The request goes back to **New** with the assignment cleared.
  - It keeps a note "Given back by <leaseholder>: <reason>", shown to the office in a banner.
  - Because it is New again, the "New requirements" task brings it back up for someone to reassign.
- **Rules:**
  - Only the current assignee can answer, by a conditional update (two answers can't both land).
  - Work that was given back or reassigned can't be answered again (404).
  - A new assignment starts without an answer, so an old "accepted" never carries over.
  - Both answers are audited (`requirement.accepted`, `requirement.given_back`).
- Agents don't answer in Railivo yet, so "Waiting for their answer" shows only for leaseholders.

## Consequences

- When agents get logins of this kind (Partner app, M7), the same endpoint shape answers for them (`assigneeType` AGENT).
- **Reminder:** the default rule "Leaseholder not answering" (trigger `REQUIREMENT_NOT_ANSWERED`) gives Ops a high-priority task to chase when work given to a leaseholder has no answer after 2 hours. It closes once they accept or give it back, and the hours can be changed under Tasks → Rules.
