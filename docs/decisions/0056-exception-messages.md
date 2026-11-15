# 0056: The customer hears why a bilty is held or sent back

Date: 2026-11-15. Status: accepted.

## Context

The plan (5.7) says a weight or contents mismatch means "hold, then notify the customer". When the office put a bilty on hold or sent it back to origin (decision 0054), nobody outside the office knew why until they called.

## Decision

- Two new message steps in Settings → Notifications: **Put on hold by the office** and **Sent back to origin**. They have their own wording in English and Hindi, and a new placeholder `{reason}`, which is the reason the office typed.
  - **Defaults:** a hold goes to the consignor (sender), who is usually the one to sort it out. A return goes to both parties.
- The message is sent **from the office action** (Put on hold, Send back to origin), not from the status. A bilty held because its price waits for a manager's approval (decision 0031) stays an internal matter and sends nothing. Resume, Mark returned, Damaged and Lost send nothing for now.
- It is queued in the same transaction as the action, like every other step, so a refused action sends nothing. It only goes out when messages are on.
