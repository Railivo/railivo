# 0020: Workflow rules and sub-steps

Date: 2026-10-22. Status: accepted.

## Context

Companies using Railivo work differently: one won't let a load be marked loaded without the PWB number, another wants the seal checked before receiving, another lets only managers deliver (docs/PLAN.md 9d, 3F-3). The core status sequence and its allowed moves are protected, so rules may only add conditions to a step, never change the sequence.

## Decision

- **A rule belongs to one target status** (the step that moves a bilty into it). It may apply to the office, agents or both, and only when a condition holds. It can require a **check** (a formula that must be true, with the company's message), a **checklist** of up to ten items, and **roles** (empty means anyone already allowed). Shared `workflowProblem` decides; it returns the first problem as a message.
- **Checked in one place.** `ShipmentEventsService.transition` checks the active rules after writing the status and the event, inside the same transaction. A problem throws, so the whole step is rolled back: on a load, nothing moves if one bilty fails, and the message names that bilty. Steps made by the system (actor `SYSTEM`) are never checked, so automatic moves can't get stuck.
- **What checks can use:** the bilty's own values, its load (number, train, PWB, MR), the delivery receiver, photo and POD-photo counts, and the company's bilty custom fields. Formulas are checked against these names when the rule is saved and run only in the safe calculator.
- **Checklists are ticks sent with the step**, as `"<ruleId>:<item>"` in `confirmed` on the load and delivery inputs. They can be set only for the steps whose screens show them (`CHECKLIST_STEPS`: load steps and delivery steps), so a rule can't block a step nobody can tick. The screens fetch the lists from `/workflow-checklists`.
- **Sub-steps** (`WorkflowStep`) are a company's own steps inside a status. Marking one done records a bilty event with a `label` through `recordStep`; the status doesn't change. A sub-step counts once per visit to its status.
- Rules and sub-steps are switched off, not deleted; saving either is audited.

## Consequences

- Any new screen that makes a status step must send `confirmed` if a checklist can apply to that step, or add the step to `CHECKLIST_STEPS` only once it does.
- Because rules are checked after the write, a check sees the bilty as it will be. A rule on a later step can't be bypassed by a different screen, because every screen goes through `transition`.
- Arriving a load that was never marked departed also makes the "in transit" step, so the agent screen shows both steps' checklists.
