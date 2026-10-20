# 0013: Office tasks, task rules and the dashboard

Date: 2026-10-20 · Status: accepted

## Decision

- **One task table** for manual tasks and tasks made by rules. A task has a title, notes, an assignee (a role, a person, or nobody = everyone with tasks access), a due time, priority, a repeat (daily / weekly / monthly) and an optional link to a bilty, load, party or agent. Completing a repeating task creates the next one from the previous due time.
- **Task rules are data, not code** (plan 9d): a trigger from a fixed list (11, covering every task list Railivo had), conditions (how long it has lasted, branches, modes, payment types, minimum amount), assignee, due-in hours, priority and an optional title with `{ref}`. Every company starts with the 11 standard rules; they can be edited or switched off, not deleted. Custom rules can be added and deleted.
- **Rules are "state-based"**: Railivo looks at the data as it is now. Each rule keeps exactly one open task per matching record, and closes it (Done, by "Railivo (work done)") when the record no longer matches. This needs no event plumbing, can't miss events, and survives edits made anywhere. Syncing runs when tasks or the dashboard are viewed, at most once a minute per company. Switching a rule off withdraws its open tasks.
- **Who sees what:** Tasks: View sees their own tasks (assigned to them, their role, or everyone); Edit adds and assigns tasks; Full sees everyone's tasks and edits rules. Tasks follow branch limits. Tasks from rules can't be cancelled by hand: they close when the work is done.
- **Dashboard** comes from one API call that returns only the blocks the person may see (bookings: bilties; operations: loads; money: deliveries; tasks: tasks). Bookings use the stored bilty totals. The 30-day chart is plain SVG; amounts are shown in thousand / lakh / crore.
- The old fixed task lists (`GET /tasks`, `OpsTasks`) are removed; the rules replace them.

## Follow-ups

- Rule triggers on custom fields and workflow sub-steps come with the customisation studio (3F).
- Task notifications (WhatsApp / SMS to the assignee) come with milestone 4.
