# 0043: Message to a leaseholder about new work

Date: 2026-11-13. Status: accepted.

## Context

A leaseholder can now see and answer work in their area (decisions 0041, 0042), but only if they look. The office had to send a link or phone them for each assignment.

## Decision

- **When the office assigns a requirement to a leaseholder**, a message is queued in the same transaction (so a refused assignment sends nothing). It names:
  - the company and the request number;
  - the route and the wanted-by date;
  - "Please accept or give it back";
  - a link to their area (`/leaseholder`) when the server knows its web address.

  It never includes the customer.
- **Only when** the company has messages switched on (Settings → Notifications, the same switch as customer messages) and the leaseholder's record has a valid Indian mobile. It uses the company's language (English or Hindi).
- **Once per assignment** (key `lease-work:<request>:<assigned time>`). Moving the work to an agent sends nothing; giving it back to the leaseholder later sends a new one.
- It goes through the same outbox as other messages (recipient `LEASEHOLDER`, event `LEASEHOLDER_WORK`). Until a WhatsApp or SMS provider is connected, it is recorded as not sent.

## Consequences

- When agents get logins of this kind, the same step can tell them (recipient AGENT).
- The wording is fixed for now; it can join the company's editable templates if they want to change it.
