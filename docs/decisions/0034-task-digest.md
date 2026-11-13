# 0034: Morning task digest for staff

Date: 2026-11-13. Status: accepted.

## Context

Tasks only help when people look at them. The blueprint asks for "a daily task digest by WhatsApp to each person" (Workflow and task engine). The message outbox (decision 0024) was built for customer messages about a bilty, but its sending, retries, claiming and providers aren't specific to customers.

## Decision

- **The outbox carries staff messages too.** `NotificationMessage.biltyId` becomes optional, and a message can name the staff `userId` instead, with recipient `STAFF`. A `dedupeKey` (unique) makes a message once-only. The dispatcher sends staff and customer messages alike, so retries, the SMS fallback and "not connected yet" apply to both.
- **A company setting, off by default.** Settings → Notifications → Morning task digest: on or off, and the hour (6 to 11 am, India time). It is separate from customer messages and uses the company's language (English or Hindi).
- **Queued by the task sweep.** After bringing rule tasks and escalations up to date (decision 0029), the 5-minute sweep queues each person's digest. It runs from the chosen hour until noon, so a server that was down at 9 still sends at 9:40, but not in the evening.
  - It goes to active office users (admin panel roles) with a valid Indian mobile on their login and at least one open task.
  - The counts (open, overdue, due by end of today) are the same as their dashboard's.
  - The key `task-digest:<user>:<date>` keeps it to one a day, even with several servers.
- **Price approvals are already tasks** (rule "Price approvals"), so approvers see them in their digest without a separate count.
- **The link** to the task list is added when the server knows its web address (`PUBLIC_WEB_URL`).

## Consequences

- Until a WhatsApp or SMS provider is connected (4c), digests are recorded as "not sent", like customer messages. The wording is a fixed template, ready to register with the provider.
- Agents (Partner app, M7) get their own digest of loads, deliveries and To Pay with the app.
