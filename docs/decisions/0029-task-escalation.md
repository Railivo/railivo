# 0029: Task escalation

Date: 2026-11-08. Status: accepted.

## Context

Workflows and tasks are the backbone (blueprint, "Workflow and task engine"). Task rules already create a task when a situation lasts too long, such as a bilty waiting for a load or delivered with To Pay due, and close it once the work is done. Nothing happened, though, when the task itself was ignored. And rule tasks were only brought up to date when someone opened the task list.

## Decision

- **Escalation per rule.** A task rule can set "still open N hours after it is due → goes to this role or person". Such a task moves to them once, at high priority, marked with when it was escalated. The move is audited (`task.escalated`). The rule refuses hours without someone to go to.
- **Once only**, by a conditional update on `escalatedAt`, so overlapping runs can't escalate twice. Editing the rule later doesn't pull escalated tasks back to the original assignee.
- **A sweep every 5 minutes** in the API brings every active company's rule tasks and escalations up to date, even when nobody is looking. It is off in tests, which call it directly. One API process is enough for now; with several, each would sweep, which the once-only update keeps safe.

## Consequences

- Escalation is one level for now: further levels, SLA timers on any workflow step and a daily digest by message follow in the workflow engine work (blueprint phase 2).
- Manual tasks don't escalate; they have no rule to say where to.
