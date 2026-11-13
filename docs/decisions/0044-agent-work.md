# 0044: Agents see and answer work given to them

Date: 2026-11-13. Status: accepted.

## Context

Requirements can be assigned to a leaseholder or an agent (decision 0036). Leaseholders got a login where they see and answer their work (decisions 0041 to 0043). Agents already have their own area (stations, loads, deliveries), but work given to them still came only by private link or phone.

## Decision

- **Agent area → Work** (`/agent/work`, `GET /agent/work`; agent and station staff roles, bilties: View): requests assigned to the agent of the signed-in login, as the same requirement sheet a link shows. The customer appears only where the office ticked "show the customer", which it does by default for an agent doing a pickup. The response carries the company's name and phone for the sheet, since agents can't read company settings.
- **Accept / Can't take it** (`POST /agent/work/:id/respond`), with the same rules as leaseholders (decision 0042):
  - accepting keeps the work, marked accepted;
  - giving back needs a reason and returns it to New for the office;
  - only the current assignee answers, once.

  Station staff answer for their agent.
- **Message on assignment** (decision 0043) now goes to agents too (`recipient: AGENT`, event `AGENT_WORK`, link to `/agent/work`), under the same conditions: messages on, valid mobile, never the customer unless shared.
- **The reminder rule** is renamed "No answer to assigned work" (trigger `REQUIREMENT_NOT_ANSWERED`). It covers agents as well as leaseholders, and the office page shows "Waiting for their answer" for both.

## Consequences

- Leaseholders and agents now share one way of receiving and answering work. Future partner kinds (truck owners, drivers) can join it as further assignee types.
