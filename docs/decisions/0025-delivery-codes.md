# 0025: Delivery codes

Date: 2026-11-05. Status: accepted.

## Context

Delivery is to be confirmed with a code sent to the consignee (docs/PLAN.md 5.6). Agents must not be able to skip it. Ops or an admin may, after speaking to the agent and the customer, with a note that is audited. The code goes by message (decision 0024), with a voice call as the last resort.

## Decision

- **A setting with messages.** "Deliver only with a code" lives in Settings → Notifications. It can only be on while messages are on, since the code is sent by message.
- **Issued by the step.** When a bilty becomes ready for collection or out for delivery, `NotificationsService.queue` makes a new 4-digit code:
  - it is drawn with `crypto.randomInt`;
  - it replaces any earlier code;
  - it goes to the consignee even if that step's message is otherwise off for them.
  - Without a valid consignee mobile no code is made, and only the office override can deliver.
  - The automatic "ready" step inside a delivery is quiet: it sends no message and makes no code.
- **Never stored in the clear for long.**
  - The bilty keeps a keyed hash (HMAC-SHA-256 with the server secret, over the bilty id and the code).
  - The message log shows the code masked (••••).
  - The message carries the code in a `secret` column only until it is sent, failed or not sent, then it is cleared.
- **Checked before the delivery's transaction.** A wrong code is counted on the bilty, so a refused delivery still counts. After 5 wrong codes, a new one must be sent. A right code is compared in constant time and cleared on delivery.
- **Sending a new code** (office or the agent at their own stations) is allowed while ready or out for delivery, three times an hour per bilty, and audited.
- **Channels:** WhatsApp, then SMS, then a voice call for messages carrying a code.
- **The override** (`withoutOtp`) needs deliveries: Full, which only the office has (agents never do), plus a note. It is audited as `bilty.delivered_without_code`. The shared `deliveryProblems` gives the form the same answers as the API.

## Consequences

- Until a provider is connected (4c), codes are made but not delivered. The company should switch codes on only once messages reach customers; the plan says so.
- 4 digits keep the code easy to read out at the counter. The 5-try limit and new codes on request keep guessing impractical.
