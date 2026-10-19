# 0008: Loads, status history and public tracking

Date: 2026-10-19 · Status: accepted

## Decision

- **A load is its own record** (`Load`), not a field typed on each bilty. It holds the train, leaseholder, agents, PWB and MR once; bilties point to it (`Bilty.loadId`). Load numbers use a per-branch, per-financial-year sequence (`LoadSequence`), like bilties.
- **The load drives bilty statuses.** Marking a load loaded, departed, arrived or received moves all its bilties together (receiving can be per bilty). The train number entered on a load is copied to its bilties' train/vehicle field, so prints and tracking read it from the bilty.
- **Train number is not needed to mark a load loaded**, only to mark it in transit. Whoever confirms loading rarely has it; a "needs train number" task list makes the gap visible instead of blocking the report.
- **Every bilty status change goes through `ShipmentEventsService.transition`**, which checks `canTransition` and writes a `BiltyEvent` (from, to, note, source OFFICE/AGENT/SYSTEM, who, which agent). Events are never edited. They are the bilty's history, the public timeline and the basis for paying agents (milestone 9).
- **Agents act only at their stations, checked in the API:** they mark loaded where the load leaves from, and arrived/received where its bilties are going. They can open a load only if it touches one of their stations.
- **Public tracking needs the bilty number plus the consignor's or consignee's mobile** (last 10 digits compared). It is a POST so the mobile stays out of URLs and logs; it is rate-limited to 10 a minute per visitor; wrong number and wrong mobile return the same message; it never returns names, addresses or amounts.
- **E-way bills:** Railivo records when transport details were updated (`Bilty.ewayUpdatedAt`) and lists the ones still pending. The update itself is done on the government portal for now.

## Follow-ups

- Train-tracking provider for live position (paid is acceptable); until then statuses are updated by hand.
- Delivery, proof of delivery and To Pay collections (3C).
- WhatsApp/SMS on each status change (milestone 4), triggered from the same events.
