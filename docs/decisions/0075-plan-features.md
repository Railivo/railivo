# 0075: Features by plan

Date: 2026-12-03. Status: accepted.

## Context

Plans list what they include (decision 0072), but every company could use everything regardless of its plan.

## Decision

- **API routes that belong to a plan feature are marked**, and a company whose plan doesn't include that feature is refused with: "<feature> is not part of your Railivo plan. Ask Railivo to move you to a plan that includes it." The check runs after sign-in and permissions.

  | Feature | What is refused |
  |---|---|
  | Customer portal | the portal itself (shipments, claims, wallet, bookings) and making portal logins |
  | Accounts and Tally export | the whole accounts area |
  | WhatsApp and SMS messages | changing message settings. No messages are queued even if they were switched on before |
  | Custom fields, reports and print designs | adding or changing custom fields, saved reports, print designs, form layouts and workflow rules |

  Own brand and the booking API aren't built yet, so nothing is gated for them.
- **Nothing is lost on a smaller plan.** What a company already made keeps working: its custom fields still show on records, saved reports still run, print designs still print, and its accounts entries are still posted. Only changing them, or using the area, is refused.
- **A company with no plan** (the platform itself, or one not yet put on a plan) has every feature.
- **The menu hides** what the plan doesn't include, from the plan's features sent with the signed-in user. A customer login of a company without the portal has nowhere to go and is refused at sign-in.
- Each company sees what its plan includes on Settings → Plan.
