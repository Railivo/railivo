# 0045: Requests are noticed, and customers aren't left waiting

Date: 2026-11-13. Status: accepted.

## Context

With online booking and the portal (decisions 0037, 0039), requests now arrive without anyone in the office taking them down. A task appears for each, but the office only sees it on the task list. A customer whose request the office declines heard nothing unless someone phoned.

## Decision

- **Badges in the office dock.** Requirements shows how many are New. Approvals shows how many price approvals are waiting. The counts come with the admin layout (`GET /requirements/new-count`, limited to the user's branches, plus the approvals list). A failure only hides the badge.
- **Declined requests from the website or portal tell the customer.**
  - The message says sorry, gives the request number and route, and asks them to call the company's number for another date or route.
  - The office's reason is not included, because it may be internal.
  - It is sent only when the company has messages on and the customer gave a mobile.
  - Requests the office took itself (counter, phone, WhatsApp) send nothing; the office already spoke to that customer.
  - It goes through the outbox with recipient `CUSTOMER`, event `REQUEST_DECLINED`.

## Consequences

- Badges refresh on page loads, not live. Live counts would need the server to push updates, which can come with notifications in the app.
- The customer hears about a booked request through the bilty's own booking message to the consignor's mobile.
