# 0015: Loading through hubs

Date: 2026-10-20 · Status: accepted

## Context

Naad sends some bilties by road to Ahmedabad. There its loading agent loads them on trains from Ahmedabad (ADI) or Sabarmati (SBT), by lease or by railway booking. Bilties can be booked from Rajkot or from Ahmedabad. The office needs to know what is on the way, what is at the hub and what is on which train (plan section 5.5a).

## Decision

- **Hubs are a master.** A hub has:
  - a name;
  - the branch whose load numbers it uses;
  - the stations it loads from (`stationIds`);
  - its loading agents (`agentIds`).

  The station and agent lists are stored as uuid arrays, like a user's branch limits: hubs are few, and the lists are read whole.
- **A dispatch is the road trip to the hub.** It is numbered like loads (`NL/RJT/DSP/26-27/0001`) and has one item per bilty, recording when the hub received it and who confirmed it. Its status (sent → received → closed, or cancelled) is recalculated from its items whenever a bilty is received, loaded or taken off a load (`dispatchStatusFor` in `packages/shared`). It is never set by hand, except for cancelling.
- **The bilty status sequence is unchanged.** A bilty on a dispatch stays *bilty generated* and carries `hubDispatchId`. The hub steps are recorded as bilty events with a `label` ("Sent to Ahmedabad hub", "Received at Ahmedabad hub"). These label events keep the current status, are not counted as status changes, and are left out of public tracking. Agent receipts are recorded with the agent, so they count in the agent work log.
- **Which loads can take a hub bilty.** A load can take a bilty that was booked from its own station and is not on a dispatch, or a bilty the hub has received, when the load's station is one of the hub's stations. The same rule (`loadableAt`) drives the list of bilties offered and the check when adding them. A bilty that is still on the way can't be loaded or cancelled. It must first be received, or taken off the dispatch.
- **Loading agents work from the agent area.** Hub stations count as the agent's stations for load actions, so marking loaded and the rest work as usual. A loading agent can also make a hub load in one step: choose the station, booking type and train, and tick the bilties waiting at the hub. The load is numbered in the hub's branch, with the agent as the loading agent.
- **Loads record how the space was booked:** lease (leaseholder and MR) or railway booking (PWB and the railway freight paid). The "load without MR" task applies only to leases.
- **Follow-up:**
  - two new standard task rules: dispatch not received (12 h); bilty at the hub not loaded (24 h);
  - the "Sent to hubs" report;
  - hub counts on the dispatches page.

  Bilties sent to a hub no longer appear in "waiting for a load".

## Follow-ups (3G-2)

- Loading charges per load or dispatch (cartage, labour, railway freight, lease), with office approval for agent entries.
- Loading agent statements, payments and balance, kept separate from To Pay; a new permission area for them.
