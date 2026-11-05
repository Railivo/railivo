# 0024: Customer notifications

Date: 2026-11-05. Status: accepted.

## Context

Consignors and consignees are to hear about every step by WhatsApp, with SMS as a fallback and voice calls for the delivery OTP (docs/PLAN.md 5.9). Sending needs the owner's Meta business verification, DLT registration and a provider account, which take weeks. The engine, wording and log can be built and tried before then. The plan lists Redis and BullMQ for background jobs, but nothing else needs a queue yet.

## Decision

- **Outbox in the database.** A step queues its messages (`NotificationMessage`, status `QUEUED`) inside the step's own transaction:
  - status changes go through `ShipmentEventsService.transition`;
  - booking goes through `recordCreated`.
  - So a refused or rolled-back step sends nothing, and every sent message belongs to a step that happened.
- **A dispatcher in the API** sends what is due every 10 seconds. Each message is claimed first (`QUEUED` → `SENDING` by a conditional update), so two servers never send the same message. A message left "sending" for 10 minutes, for example after a restart, goes back to the queue. This replaces Redis/BullMQ until there is more background work; the outbox table moves to a queue unchanged if needed.
- **Channels and retries.** WhatsApp first, then SMS. If both fail, the message is tried again after 2 and 4 minutes, then marked `FAILED` with each channel's reason. Voice calls come with the delivery OTP (4b).
- **Providers behind one interface** (`NotificationDriver`), chosen by `NOTIFY_DRIVER`:
  - `none` (the default) records messages as `NOT_SENT`, so the office sees what customers would get;
  - `log` prints them, for development;
  - the real provider (Gupshup, MSG91 or Exotel) is added as a driver in 4c.
- **Per company, off by default.** `CompanyProfile.notificationSettings` holds:
  - on/off;
  - the language (English or Hindi to start);
  - which steps go to the consignor and which to the consignee;
  - the company's own wording.
  Wording equal to Railivo's is stored as "not changed", so improvements to the defaults still reach it. Placeholders are checked on save, and an empty value leaves no gap.
- **Who gets it.** A party gets a message only when the bilty has a valid Indian mobile for them. The same number gets one message even if it is both consignor and consignee. Logs print only the last four digits.
- **Log on the bilty.** Anyone who can see the bilty sees its messages: step, party, number, wording, channel, status and reason.

## Consequences

- WhatsApp business-initiated messages and DLT SMS must use registered templates. When the provider is connected, each step's wording is registered as it stands. Changing wording later means registering it again, and the settings page says so.
- Messages are rendered when queued, so the log shows exactly what was sent even if the wording changes later.
- The dispatcher runs in every API process. Claiming makes this safe; one process is enough for now.
