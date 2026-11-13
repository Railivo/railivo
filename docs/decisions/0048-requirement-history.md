# 0048: A requirement's history in plain words

Date: 2026-11-13. Status: accepted.

## Context

A requirement can pass through many hands: taken down, given to a leaseholder, moved to an agent, taken back, accepted, given back, booked. Every step was audited, but the office could only see the current state. "Who gave this to whom, and did they answer?" needed someone to ask around.

## Decision

- **History on the requirement page** (`GET /requirements/:id/history`, same access as the requirement): every step from the audit log, oldest first, each with when and who. Examples:
  - "Asked on the website", "Taken down", "Given to Shree Leasing, with the customer shown";
  - "Moved from Shree Leasing to RJT Agent", "Private link made to send";
  - "Accepted", "Given back: no space this week", "Taken back";
  - "Declined: …", "Reopened", "Booked as bilty …".
- **Who:** the office user who did it, "Website" for requests from the public site, and the leaseholder or agent by name for their own answers.
- Nothing new is stored: the audit log is the record, and it is never changed (CLAUDE.md).

## Consequences

- The same pattern can give loads, bills and approvals a readable history.
