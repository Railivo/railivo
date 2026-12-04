# Railivo: Product & Build Plan

Status: **v8** · Last updated: 2026-10-21

This is the single source of truth for what Railivo is, how it works, and the order we build it in. If something in the code disagrees with this document, one of them is wrong and we fix it. Changes to this plan are made here first, then in code.

**What changed in v8** (from the owner on 2026-10-21, after comparing with OnlineLR, which Naad uses today): new milestone **3I Office essentials** (new section 5.11), done to a professional standard. It comes in three parts:
- **Bilty extras:** goods lines with HSN, demurrage, TDS, round-off, hiding freight on print, copying a bilty, sharing by WhatsApp or link, and a financial-year switch.
- **Customer documents:** GST invoices and consolidated TBB bills, money receipts, delivery slips, quotations that become bilties, and credit and debit notes.
- **A full accounts book with Tally export.**

The order is now 3I-1, 3I-2, then 3H photos, then 3I-3 accounts. Road trucking (trucks, drivers, truck hire, advances, transit memo) comes later. E-way bill auto-fill waits until the owner chooses a GSP provider. The truck load board ("live bid") is not planned.

**What changed in v7** (from the owner on 2026-10-20): **loading through a hub** (new section 5.5a). Bilties from any station are sent to a hub such as Ahmedabad, where a loading agent loads them on trains from nearby stations, by lease or railway booking. Railivo follows them from sent, to received at the hub, to loaded, and then the train. The agent's loading costs (local cartage, labour, railway freight, lease) are billed to us on a weekly or monthly statement, kept separate from To Pay money. **Photos** (new section 5.10): ops and agents add parcel photos to a bilty, there is a gallery, and proof-of-delivery photos are taken at delivery. Photos are stored in Cloudflare R2. These come next as milestones **3G** and **3H**, before the rest of 3F.

**What changed in v6** (from the owner's answers on 2026-10-20): Railivo is sold on subscription to freight forwarders, cargo and logistics companies, agents and anyone starting or running a logistics business, so **every module must be customisable from the admin screens**. New milestone **3F Customisation studio** (section 9d): custom fields with types, formulas and conditions; formula charges; workflow rules per status step; form, print and report builders. GST, money totals, bilty numbering and the core status sequence stay protected. Office tasks in 3E are built on **editable task rules**. The design system and two-level navigation (top sections, left page dock) are in decision 0012.

**What changed in v5** (from the owner's answers on 2026-10-19): milestone 3 continues as **3C permissions** (editable roles with None / View / Edit / Full per area, per-user overrides, branch limits; new section 9b), then **3D delivery and money**, then **3E reports, dashboard and office tasks** (automatic and manual tasks, every report listed in new section 9c, all exportable to Excel).

**What changed in v4** (from the owner's answers on 2026-10-19): next comes "Run the business" (milestone 3): staff and agent logins, loads with train numbers and manifests, status updates by ops and agents, tracking, delivery and To Pay collections (customer direct or through an agent who deducts a service charge). Customer notifications by WhatsApp with SMS and voice-call fallback, and OTP-based delivery, follow in milestone 4 (new section 5.9). Go-live with real bilties is milestone 5; online booking moves to milestone 6.

**What changed in v3** (from the owner's answers on 2026-10-18): Railivo is a software product by Naad Logistics, sold to other logistics companies as tenants. Naad Logistics is tenant #1 and runs Railivo public bookings. Everything is configurable from the admin panel (new section 9a). The bilty follows Naad's LR, with rail, road and air modes, a fixed-amount option, extra charges, To Pay / Paid / TBB, automatic CGST + SGST / IGST / UTGST, branch-and-mode numbering per financial year, and four print copies. Milestone 2 is split into 2A (bilty) and 2B (online booking).

**What changed in v2** (from the owner's answers on 2026-10-18): railway stations with agents replace Railivo warehouses; rates are per kg, set per origin station → destination station; ops can create a **bilty** (LR) with the rate filled in from the rate master (new section 5.8); leases are reference records rather than live capacity; Railivo pays agents, who pay leaseholders.

---

## 1. What Railivo is

**Railivo is a logistics software product by Naad Logistics**, and it is used in two ways:

1. **Railivo, the public service.** Naad Logistics runs public bookings under the Railivo brand ("Railivo, a product of Naad Logistics"). In the software, Naad Logistics is **tenant #1**.
2. **Railivo, the software for other companies.** Other logistics, courier and cargo companies buy Railivo and use it as their own platform. Each is a separate **tenant** with its own name, branding, domain, branches, GSTINs, rates, agents, customers and bilty numbers, and never sees another tenant's data.

**Everything is configurable.** Settings, masters, numbering, taxes, charges, print layouts and terms are edited in the admin panel, never in code. The **platform super admin** (the Railivo owner) can change everything for every tenant. Each tenant's own admins manage their own company.

How a Railivo tenant works, using Naad Logistics as the example: anyone in India can book a railway parcel online in a few clicks. The customer chooses **doorstep pickup** or **self-drop at the origin station's parcel office**. Railivo issues its own **LR, also called a bilty (consignment note)**, books the shipment on rail through **leaseholders** (wagons and parcel space held on government tenders), and uses its **agent network** to handle it at origin and destination stations.

There are no Railivo warehouses: **each railway station's parcel office acts as the warehouse**, and the agent who works that station keeps the goods safe. One city can have several stations (for example Kolkata: Howrah HWH, Shalimar SHM, Santragachi SRC, Sankrail yard).

The same platform serves customers, businesses (courier, cargo and freight-forwarding companies), agents, leaseholders, drivers and Railivo staff. Later, partners can run it as their own brand (**white-label**).

**Who buys Railivo (subscription):** freight forwarders like Naad, cargo and logistics companies, agents, and anyone starting a new logistics business or wanting to run an existing one properly. Each shapes Railivo to their own way of working from the admin screens (section 9d), without code changes. **For the general public** there is one simple online portal to book railway parcels, schedule pickups, and follow the parcel through pickup, rail and delivery, with drivers connected through the Partner app.

## 2. Why the last attempt failed, and how this plan prevents it

The workflow and structure weren't clear enough to finish and release. This plan addresses that in four ways:

1. **Workflows first.** Every flow (booking, pickup, LR, rail movement, delivery, refunds) is written step by step in section 5 before it's coded. The shipment has one defined list of statuses and allowed transitions (section 6). Code cannot move a shipment to a state the plan doesn't allow.
2. **Fixed structure.** One repository, one folder layout (section 10), one set of conventions written in `CLAUDE.md`. Every feature goes in a known place.
3. **Releasable milestones.** The build is split into milestones (section 12). Each ends with something working on a test server that you check and approve. No milestone starts until the previous one is approved.
4. **Decisions are recorded.** Important choices go in `docs/decisions/` with the reason, so we don't revisit them by accident.

## 3. Principles

- **The core flow never breaks.** Book, pay, pick up, LR, rail, deliver. Money and statuses must always be correct. Features come second.
- **All-India from day one, honest about coverage.** Anyone in any pincode can get a quote. What they can book depends on serviceability (section 7), which you control from the admin panel.
- **Multi-tenant from day one.** Every record belongs to a tenant (Naad Logistics now, other logistics companies later), so white-label needs no rebuild.
- **Configure, don't hard-code.** Company details, branches, rates, routes, serviceability, charges, taxes, bilty numbering, print copies and terms are data that admins edit, not code. If something can reasonably differ between tenants, it's a setting.
- **Everything is audited.** Every status change, price change and payment records who did it and when.
- **One codebase, shared logic.** Pricing, validation and status rules are written once and used by the web, mobile apps and server.

## 4. Who uses Railivo

| Role | App | What they do |
|---|---|---|
| **Customer** (individual or small business) | Web + customer app | Quote, book, pay, choose pickup or self-drop, track, download LR and invoice, raise issues |
| **Business client** (courier, cargo, forwarder, regular shipper) | Web + customer app, later API | Everything a customer does, plus team logins, bulk booking, credit account, monthly invoices |
| **Pickup driver** | Partner app | See assigned pickups, navigate, verify parcel, take photos, collect with OTP, hand over to the origin station's agent |
| **Agent** (and their station staff) | Partner app + web | Work one or more stations: receive self-drops and pickups, weigh, keep goods safe at the parcel office, hand over to the leaseholder, confirm loading; at destination receive, hold and deliver or hand over to the receiver. Paid by Railivo; pays the leaseholder |
| **Leaseholder** | Reference record now; Partner app later | Holds the train lease from Railways. Usually reached through an agent. Pays Railways and receives the Money Receipt (MR) |
| **Platform super admin** (Railivo owner) | Web admin | Everything, for every tenant: create tenants, branding, domains, all settings and masters, subscriptions (tenant management screens arrive in M10) |
| **Tenant admin and ops** (e.g. Naad Logistics staff) | Web admin | Manage their company settings, branches, masters (section 8) and rates; create bilties for walk-in, phone and agent bookings; assignments, exceptions, refunds, payouts, reports |
| **White-label tenant** (later) | Their branded web and app | Same as above, for their own customers and brand |

**Two mobile apps, not seven:**
- **Railivo app** for customers and business clients.
- **Railivo Partner app** for drivers, agents and their station staff, and later leaseholders. After login, each person sees only the screens for their role.

## 5. Core workflows

### 5.1 Quote and booking
1. Customer enters origin pincode, destination pincode, and parcel details: type, count, weight, dimensions and declared value.
2. The system checks serviceability for both pincodes and finds lanes with available capacity (section 7).
3. It shows a price breakdown (section 9) and an estimated delivery window, with the pickup and self-drop options available at origin.
4. Customer enters sender and receiver details and confirms the contents aren't on the prohibited list.
5. Customer pays online (UPI, card, netbanking), or a business client books on credit.
6. Booking is **confirmed**. Customer gets a booking ID by SMS, WhatsApp and email, plus a printable label or QR code.

*Built first (decision 0037):* **Book a railway parcel** on the website takes stations, pickup or self-drop, goods, sender and receiver, shows a live estimate from the rate master, and sends the request to the office as a Website requirement. The office calls to confirm and books it. The customer checks the request with its number and mobile. Payment online and pincode serviceability come later.

*Customer portal (decision 0038):* the office gives a business customer's people a login from the customer's page (temporary password, shown once). They sign in on the same page as staff and see only their own bilties: tiles for booked, on the train, at destination, delivered and needs attention, what they owe, and each shipment's journey.

### 5.2 First mile: pickup
1. Ops (or auto-assignment by area) assigns a driver.
2. Driver gets the task in the Partner app and the customer gets the driver's name and phone number.
3. At pickup: the driver checks the parcel against the booking, records weight, takes photos and collects it using the customer's **OTP**.
4. Driver hands it over to the agent at the origin station, who scans and accepts it.

### 5.3 First mile: self-drop
1. Customer gets the origin station's parcel office address, the agent's contact, hours and a drop QR code.
2. The agent scans the QR, verifies the parcel and accepts it.
3. If the customer doesn't drop it within N days (configurable), the booking is flagged for follow-up or auto-cancellation.

### 5.4 Origin station and LR (bilty)
1. The agent weighs the parcel. If the chargeable weight exceeds what was booked by more than the tolerance, the customer is asked to pay the difference before dispatch. They're notified with photos and a payment link.
2. **The LR (bilty) is generated** with a Railivo bilty number, final weight and charges. The customer can download it.
3. Parcels get Railivo labels with barcode or QR.

### 5.5 Rail movement
1. Ops groups bilties for the same route into a **load** and assigns the train number, departure date, the leaseholder or lease, and the origin and destination agents.
2. Ops prints the **load manifest** (all bilties on the load, packages, weights). Ops can also prepare the manifest for a leaseholder based elsewhere (e.g. Ahmedabad) whose loading at Rajkot Naad handles, because the customers are Naad's.
3. **Loading is confirmed** by whoever reports it: the leaseholder directly, or the agent who loaded. Ops or the agent marks the load **loaded**, recording who confirmed it and when, plus the railway parcel way bill (PWB) number and the leaseholder's **Money Receipt (MR)** when available.
4. **Train number can follow loading, but is required before in transit.** Whoever reports the loading often doesn't have it yet. Entering it on the load copies it to every bilty on the load; a loaded load without one is the first item on ops' task list ("Enter train number").
5. **E-way bills:** when goods move by rail, the e-way bill's transport details must be updated. Railivo shows which bilties on a load need it and records when it was done (direct e-way bill portal integration comes later).
6. Status moves to **in transit**. Live train position comes from a train-tracking provider chosen in milestone 3 (Indian Railways has no official public API, so the provider must be swappable); until then ops update manually.
7. At destination, the **destination agent or ops** marks it **arrived** and **received** (held safely at the parcel office). Receiving can be bilty by bilty, so a short or missing parcel stays visible as "arrived, not received".
8. Only issued **rail** bilties booked from the load's station can go on it, or bilties received at a hub that loads from that station (section 5.5a), and only while it is being prepared. Taking a bilty off, or cancelling the load, puts its bilties back to "bilty generated". A bilty on a load must be taken off before it can be cancelled.
9. Load numbers follow the bilty pattern per branch and financial year: `NL/RJT/LOAD/26-27/0001`.

Load statuses: **being prepared → loaded → in transit → arrived** (or **cancelled** while being prepared). Bilty statuses on the load: added to load → handed to rail → in transit → arrived at destination → received at destination.

**Every status change is recorded** on the bilty with who made it (office or agent), when, and a note. The bilty page shows this history, and it is the record used to pay agents.

**Public tracking:** anyone with the bilty number and the consignor's or consignee's mobile can see the route, status, train number and history, never names, addresses or amounts. A wrong number and a wrong mobile give the same answer, and lookups are rate-limited.

Both **ops and agents** update statuses. Agents log in with their own account and only see bilties at their stations. Each update records who did it, which is the basis for paying agents for their work (settlements, milestone 9).

**Who pays whom:** Railivo pays the agent; the agent pays the leaseholder; the leaseholder pays Railways (deposits and per-trip charges) and receives the MR.

**Who assigns work (owner, 2026-11-13):** the operator is the first to know about every requirement, including public bookings, and assigns it to a particular leaseholder or agent. Leaseholders get the load details as soon as they exist: **Send to leaseholder** on a lease load shares a private link with the train, date, compartment, MR and each bilty's packages, weight and goods. It never includes customers, freight or To Pay (decision 0035). Every request lands first in **Requirements** (decision 0036): New → Assigned to a leaseholder or agent (their private link shows the route, date and goods, and the customer only if the office chooses) → Booked as a bilty, or Declined with a reason. Each requirement shows its history in plain words, from the audit log (decision 0048). Typing a saved customer's name links the requirement to them, fills their mobile and email, and offers their saved pickup places (decision 0050). **Leaseholder logins** (decision 0041): the office gives a leaseholder's people a login from the leaseholder's page; they see the work given to them, their lease loads (no customers, freight or To Pay) and their MR total for the month.

### 5.5a Loading through a hub (e.g. Ahmedabad)
Some bilties are not loaded where they were booked. Naad sends them by road to **Ahmedabad**, where its loading agent there loads them on different trains: from Ahmedabad (ADI), or from Sabarmati (SBT) after moving the goods there locally. The train is booked through a lease or directly with the railway. The agent pays the labour, and bills Naad weekly or monthly.

1. **Loading hubs** are a master (Masters → Loading hubs): a name (e.g. Ahmedabad), the stations it loads from (ADI, SBT) and its **loading agents**. A tenant can have any number of hubs.
2. **Hub dispatch.** Ops picks issued rail bilties that are not on a load, from **any station** (the bilty can say Rajkot → Howrah or Ahmedabad → Howrah), and sends them to a hub. A dispatch records:
   - the hub and its loading agent;
   - the date sent;
   - the vehicle, transporter and driver's mobile;
   - notes.

   Ops prints a **dispatch list** (packages and weights per bilty). Numbers follow the load pattern: `NL/RJT/DSP/26-27/0001`.
3. **Received at the hub.** The loading agent (in the agent area) or ops confirms what arrived, bilty by bilty, so a short or missing parcel stays visible. A dispatch is **sent → received → closed**. It closes by itself when every bilty on it is on a load, and can be cancelled while nothing is received. Taking a bilty off a dispatch puts it back with the branch.
4. **Hub loads.** The agent or ops makes a load at one of the hub's stations, the same kind of load as section 5.5. It takes bilties **received at that hub**, whatever station they were booked from. The load records how it was booked:
   - **lease:** the leaseholder, and the MR;
   - **railway booking:** the PWB and the railway freight paid.

   From there it is the normal flow: loaded, train number, in transit (followed on the train), arrived, received. A bilty can be on only one open dispatch and one load at a time.
5. **Bilty status stays protected.** Being sent to a hub doesn't add a status. The bilty stays *bilty generated* until it is on a load. Its page and lists show where it is, for example "Sent to Ahmedabad hub (DSP no.)" or "At Ahmedabad hub since 21 Oct". The dispatch steps are recorded in the bilty's history.
6. **Loading charges.** On a hub load or a dispatch, the agent or ops enters what the work cost. Each line has a type, an amount and a note. The types are a setting: local cartage (e.g. to Sabarmati), labour/hamali, railway freight, lease charge, other. Charges entered by an agent wait for **office approval**. An approved charge can't be changed once it is on a statement.
7. **Loading agent statement.** Each loading agent has a billing cycle (weekly or monthly). The statement for a period lists the approved charges, by load and dispatch, with totals by type. **Payments to the agent** are recorded with amount, date, mode and reference, and settle the oldest charges first. A payment entered by mistake can be cancelled with a reason. The agent's **balance owed** is always shown. This is **separate from the agent's To Pay balance** (section 5.6), which is money the agent owes Naad. The two are never netted automatically.
8. **Follow-up.** The "Sent to hubs" screen and report show what is on the way, at the hub and not yet loaded, with how long each has waited. Task rules (section 9c) remind ops when a dispatch isn't received, or a bilty isn't loaded, within the hours set. After loading, the train is followed like any load.

*Built in 3G-1 (decision 0015):* loading hubs, dispatches with print, receiving at the hub (agent or office), hub loads by lease or railway booking, the bilty's hub status and history, the "Sent to hubs" report and both task rules. Loading charges with approval, loading agent statements (weekly or monthly), payments and the new permission area followed in 3G-2 (decision 0016).

**Screens:** Operations → Hub dispatches (new, list, dispatch page with print); the load form's booking type and loading charges; Money → Loading agents (statements, payments, balances). In the agent area, loading agents see Hub (dispatches to receive, bilties at the hub, make a load) and My loading charges.

### 5.6 Last mile: delivery
1. Delivery to the receiver's door by an assigned driver, or **self-collection** from the destination agent at the station. This is chosen at booking.
2. **Delivery is confirmed with an OTP** sent to the consignee when the parcel is ready (section 5.9). If the OTP can't be used, **only ops or an admin** can confirm the delivery without it, after speaking to both the agent and the customer, and must note that; this is audited. Agents cannot skip the OTP. Requiring the OTP is a setting (Settings → Notifications), to switch on once messages actually reach customers (4c); until then deliveries are confirmed by name and mobile of the receiver.
3. **Proof of delivery is optional; each station has a setting for whether it's required**: receiver name and mobile, and **POD photos** (section 5.10). A station can also require a photo. A signature comes later.
4. **To Pay collection** is recorded at delivery:
   - **Customer paid Naad directly** (UPI, bank transfer, cash at office): amount, mode, reference.
   - **Agent collected**: amount collected, the agent's service charge deducted (entered each time; it varies), and the balance the agent owes. When the agent sends the money, the remittance is recorded against one or more bilties.
   - Each agent has a running **balance of To Pay money collected but not yet remitted**. An agent can have a **credit limit** on it, beyond the money in their wallet; past it they must send money in before collecting more (decision 0069).
   - A remittance is recorded against the agent collections it settles, and normally must add up to exactly what they owe for them (collected − service charge). Sometimes an agent sends only part: someone with the **Agent part payments** permission can accept less, with a note; it settles the oldest bilties first and the rest stays on the agent's balance. A remittance entered by mistake can be cancelled; its collections become due again. A payment can be cancelled (with a reason) only while it is not part of a remittance.
   - Payments can also be recorded before delivery (e.g. paid at the office), but never more than is still due on the bilty.
5. Bilty is **delivered** and closed. Before delivery the agent or office marks it **ready for collection** (station delivery) or **out for delivery** (door); a failed door delivery comes back to the agent. Delivering a bilty that is still with the agent takes it through the right step automatically.
6. **A To Pay bilty can only be delivered once fully paid.** Only someone with full access to deliveries (the office, never an agent) can deliver it with money still due, and must say why; it is marked on the bilty and stays on the "To Pay due" list.

**Screens:** Deliveries (received, ready/out, To Pay due, delivered), the bilty's "Delivery and payments" section, Agent balances with each agent's statement and remittances, and in the agent area: Deliveries and My To Pay.

### 5.9 Customer notifications
- Consignor and consignee are informed **at every step**: bilty created, loaded (with train number), arrived, out for delivery or ready for collection (with the delivery OTP), delivered.
- Each message goes by **WhatsApp**. If the number isn't on WhatsApp or the message fails, it falls back to **SMS**, then an **automated voice call** for important steps such as the delivery OTP.
- Messages use templates the admin can edit, in English and Hindi to start. Every message sent and its delivery status is logged on the bilty.
- **WhatsApp number:** Naad's existing WhatsApp Business number will be used. Automated messages need it connected to Meta's WhatsApp Business Platform through a provider. Some numbers can keep using the WhatsApp Business phone app at the same time (Meta's "coexistence"); the provider confirms whether Naad's number can. Otherwise the number moves to the platform and the phone app stops working on it.
- **Owner's prerequisites** (these take days to weeks, so start early): Meta business verification for Naad Logistics, SMS sender ID and template registration on the DLT portal, and accounts with a WhatsApp/SMS/voice provider (e.g. Gupshup, MSG91, Exotel).
- *Built in 4a (decision 0024):* the notification engine.
  - **Settings → Notifications:**
    - switch on or off (off until switched on);
    - choose English or Hindi;
    - choose which steps go to the consignor and which to the consignee (booked, loaded, arrived, ready for collection, out for delivery, delivered);
    - edit the wording in both languages, with placeholders filled from the bilty.
  - **Queued with the step, sent after it.** Messages are queued in the same transaction as the step, so a refused step sends nothing. A dispatcher then sends them by WhatsApp, falling back to SMS, and tries a failed message again twice before marking it failed.
  - **Message log:** the bilty page shows every message, to whom, by which channel, and what happened.
  - **Until a provider is connected,** messages are recorded as "Not sent" so the office can see what customers will get.
- *Built in 4b (decision 0025):* delivery codes.
  - **The setting:** Settings → Notifications → "Deliver only with a code" (needs messages on).
  - **Sending:** when a bilty becomes ready for collection or out for delivery, the consignee gets a new 4-digit code by WhatsApp, SMS, or a **voice call** if neither reaches them. The message log shows the code masked, and the code itself is not kept once sent.
  - **Delivering:** needs the code. Five wrong codes lock it until a new one is sent, by the office or the agent, at most three times an hour.
  - **Without the code:** agents can't skip it. Ops or an admin (deliveries: Full) can, with a note; this is audited.
  - Still to come: the real WhatsApp/SMS/voice provider (4c) once the owner's accounts exist.
- *Built (decision 0056):* when the office **puts a bilty on hold** or **sends it back to origin**, the customer is told, with the reason the office typed (`{reason}`). By default a hold goes to the consignor and a return to both. Holds for a price approval send nothing.

### 5.7 Exceptions (built in from the start, not added later)
- **Cancellation** before pickup: full or partial refund according to the cancellation policy.
- **Weight or contents mismatch**: hold, then notify the customer, then pay the difference or return.
- **Missed train or delay**: re-assign to the next available lease and update the customer's estimate.
- **Damage, shortage or loss**: claim raised with photos. Ops investigates and settles against insurance or liability rules.
  - *Built (decision 0051):* **Claims**. The customer reports a problem from the shipment page in their portal, or from the public tracking page with the bilty number and their mobile (decision 0063), or the office raises one from the bilty. Each claim gets a number (`<tenant>/CLM/<fy>/0001`) and moves Open → Being looked into → Settled with an amount, or Rejected with a reason the customer sees. Raising and looking into one needs Bilties: Edit; settling or rejecting needs Bilties: Full. The office note and staff names stay inside the office. **Photos on a claim** (decision 0052): the customer adds them from their portal while the claim is open (up to 10), and the office at any time; they are kept with the bilty's photos as Damage. When messages are on, the customer gets a message when the claim is settled or rejected (decision 0053). **Settling issues a credit note** (decision 0060): unless unticked, a credit note for the settled amount, GST included, is made on the bilty in the same step and posted to the accounts. It can be at most what was charged on the bilty; anything beyond that is paid separately.
- **Undeliverable**: retry, hold with the destination agent, or return to sender (RTO) with charges.
- *Built (decision 0054):* **Exceptions** (Operations) lists bilties stuck or with a problem, longest waiting first: failed delivery attempts (sent out and brought back), on hold, returning to origin, damaged and lost, with the reason and any claim. The bilty page has **Put on hold / Resume / Send back to origin / Mark returned / Mark damaged / Mark lost**, each one status change with its reason in the history, audited. Hold is refused while the bilty is on a load being prepared, and resume while its price waits for approval. Marking lost needs Bilties: Full. Holding and sending back tell the customer why (decision 0056). **Return charges** (decision 0066): marking a bilty returned can add charges, issued as a debit note on it with GST.
- *Built (decision 0057):* **Missed the train?** on a load not yet in transit moves it to the next train and date with a reason. Bilties keep their status, and their history and the audit log record it. The sender and receiver are told the new train and date when messages are on. A change of lease is made by editing the load.
- *Built (decision 0058):* a load has an **expected arrival** date, which customers see as "Expected by" on tracking and in their portal while the parcel is on its way. **Train running late?** on a loaded or in-transit load sets a new date with a reason. Each bilty's history and the audit log record it, and the sender and receiver are told when messages are on.

### 5.8 Bilty (LR) created by ops (walk-in, phone and agent bookings)
How most shipments are booked today. Uses the same bilty, statuses and rates as online bookings. The layout follows Naad Logistics' current LR.

1. Ops opens **New bilty** and chooses the **branch** (e.g. Rajkot) and **transport mode**: **Rail**, Road or Air.
2. Ops types **From** and **To**: stations for rail (type "RJT" or "Rajkot" and pick from the matches), cities for road and air. A station that isn't in the master yet can be **added from the form** by someone allowed to edit masters: railway code (letters only, e.g. NDLS), station name and city, checked and saved to the station master. The **rate fills in from the rate master** for that mode and route (section 9).
3. **Rate basis:** *per kg from the master* (default) or a **fixed amount** (e.g. "₹4,000 FIX"). If there's no rate in the master, only a fixed amount can be used. The bilty records which basis was used.
4. **Parties:** consignor and consignee (name, address, GSTIN, mobile), plus an optional separate delivery address. Saved parties can be picked from the **customer master** (Masters → Customers), which supports search by name, mobile or GSTIN.
5. **Goods:** number of packages, packing (e.g. Wooden Box), said to contain (e.g. Hardware), actual weight, chargeable weight; customer's invoice number, date and value; **e-way bill number** (a warning is shown when the declared value is at or above the e-way bill threshold in settings and no number is entered; exemptions exist, so it does not block the bilty).
6. **Extra charges**, added only when they apply or the work was done, from a list the admin controls: service, pickup, delivery, loading-unloading, packing, docket, insurance, hamali, other. Each has an amount and an optional note.
7. **Payment type:** **To Pay** (consignee is billed), **Paid** (consignor is billed), or **TBB, to be billed** (a credit customer is billed on their weekly, fortnightly, monthly or two-monthly cycle). Advance received is recorded.
8. **GST is worked out automatically** (section 9): CGST + SGST, IGST, or CGST + UTGST, depending on the billed party's state and the branch's state, at the mode's GST rate.
9. **Delivery type:** door or station. **Risk:** owner's risk, or insured (company, policy, date, amount).
10. The system shows the full calculation live: freight + charges = subtotal, GST, advance, grand total.
11. On save, a **bilty number** is issued from that branch and mode's series for the current financial year (section 9a), and the bilty stores a **copy of the rate, charges and tax used**, so later changes to masters never change an existing bilty.
12. Ops prints **four copies: Shipper, Consignor, Consignee, Accounts** (A4 PDF) with the tenant's header, branch GSTIN, PAN, bank details, payment QR, branches and terms.
13. **Train number** is optional at booking and comes from the load (section 5.5): it can be entered after loading and is required before the load goes in transit. The train number is used for live tracking (milestone 3).

### 5.10 Photos and proof of delivery
1. **Photos belong to a bilty or a load.** Each has a category, an optional caption, who took it and when. The categories are parcel, packing, loading, arrival, damage, proof of delivery (POD) and other; letting each company rename them comes with the builders (3F-4). **Load photos** (e.g. the goods as loaded) go to the destination agent with the manifest and LRs through "Send to agent".
2. **Who adds them.** Ops add photos from the bilty page. Agents add them from the agent area, for bilties at their stations or their hub. Both can use the phone camera or the gallery, and several photos at once. Photos are made smaller in the browser before upload (about 1600 px, a few hundred KB), so uploads work on a phone network.
3. **POD photos** are taken in the delivery step, by the office or the agent, with the camera in the Deliver form. Where the station's setting needs proof of delivery, a bilty can't be delivered without the receiver's name and mobile and at least one POD photo. The rule is in the shared `deliveryProblems`, so the form and the API agree.
4. **Gallery.** The bilty page shows its photos, and they open full size. Operations → Photos shows every photo, newest first, filtered by date, branch, station, agent, category and bilty number. The agent area has the same gallery for the agent's own bilties.
5. **Rules.** Photos are images only, up to 10 MB each. They are kept private and shown through short-lived links, never public URLs. Public tracking does not show photos. A photo can be removed, with a reason, by the person who added it on the same day, or by someone with full access to bilties. A removal is audited, and the photo is kept for audit.
6. **Storage.** Files go to **Cloudflare R2**, which is S3-compatible, behind a small storage layer, so the provider can change (e.g. AWS S3 Mumbai at go-live) without code changes elsewhere. Development and tests keep files on the machine. Until R2 is connected, a hosted server refuses uploads with a clear message (decision 0018).
7. **Built in parts.** 3H-1: storage, office photos on bilties and loads, the gallery, and photos on shared links. 3H-2a: agents' photos from the agent area (POD in the Deliver step, loading and arrival photos on loads, an agent Photos page; agents remove only their own, on the same day), and POD photos required where the station says so. 3H-2b: KYC documents and the logo and letterhead. When agents print marking stickers from the agent area, each agent gets their own marking code for `{mark}`.

### 5.11 Office essentials (milestone 3I)
Everything Naad's office does today in OnlineLR, done to a professional standard: clear screens, explained actions, good prints.

**3I-1 Bilty extras**
1. **Goods lines.** A bilty can have several goods lines. Each line has a description, packing, packages, an optional weight and an **HSN/SAC code**. The bilty's packages and weights stay the totals that freight is worked out on, and the print lists every line.
2. **Demurrage.** A rate per hour or per day after a free period, with the loading and reporting dates. Railivo works out the amount and offers it as an extra charge, which can be changed. Like every charge, it goes through the bilty totals.
3. **Round-off.** A company setting rounds the grand total to the nearest rupee. The difference shows as its own line, worked out in `calculateBiltyTotals`, so the API and the printed bilty always agree.
4. **TDS.** A customer may deduct TDS when paying. The payment records the TDS amount, which settles the bilty along with the money received and goes to the TDS ledger (3I-3).
5. **Hide freight on print.** The company chooses which copies print amounts. A bilty can also hide amounts on every copy ("as agreed").
6. **Copy a bilty.** "New bilty like this" fills a new form from an earlier bilty: the parties, route, goods and rate, but no number, dates or money received.
7. **Quick bilty** (decision 0033). For a returning customer at the counter: type the consignor's mobile or GSTIN, and their latest bilty opens as a copy with the cursor on packages. Enter saves and opens the print dialog, and the print page leads back to the next quick bilty.
8. **Share.** Bilties can be shared by WhatsApp, by email, or as a PDF download. The link is a private one that expires, never a public address. **Send to agent:** from a load, one tap opens WhatsApp to the destination agent with a private link to the manifest and every bilty on it, and the load photos once photos exist (3H). This is how the office sends the agent a reference when the goods are dispatched.
9. **Financial-year switch.** Every list and report opens on the current financial year and can switch to another.
10. **Marking stickers.** One sticker per package, from the bilty page or for every bilty on a load. Stickers never show amounts.
   - **Layouts are designed per company** in Settings → Stickers. A layout is up to 10 lines. Each line mixes the company's own text with fields in curly brackets: destination and origin code and city, destination agent (name, contact, mobile), consignee and consignor, bilty number and date, mode, contents, packing, load and train number, and package counts. Each line has a size, style (bold, normal, white on black), capitals, and top or bottom. A layout can show a QR code (`RLV|<bilty no.>|3/10`) for scanning packages in the apps later. A live preview shows two sticker sizes.
   - **Load marking:** `{dest_pkgs}` counts every package on the load going to that destination, across bilties, and `{dest_pkg}` numbers them. So `{to_code}/{mark}/{dest_pkgs}/{agent}` prints `MAS/NS/12/AJIT` on each of the 12 parcels to Chennai, whose agent is Ajit. The agent is the load's destination agent, or the agent set up for that station. Load stickers are grouped by destination.
   - **Marking code:** each company (and later each agent marking parcels) sets its short code once, e.g. NS for Naad Services, printed by `{mark}` so the destination knows whose parcels they are. Left empty, it is the company code from bilty numbers.
   - Every company starts with two layouts, "Standard" and "Load marking". The print page can switch between layouts. Big lines shrink to stay on one line across the sticker.
   - **Auto size:** the biggest stickers that fit all the packages on one A4 page: 1, 2, 4, 6, 8, 10, 12, 16 or 20 a page. There are at most 20 a page; more packages continue on further pages.
   - **Other paper:** a fixed A4 grid to match pre-cut sticker sheets, or a 100 × 150 mm label printer (one label per package).
   - **Used sheets:** "Start at sticker" leaves the first places empty, to use a sheet that is already partly used. Cut lines can be turned off.

**3I-2 Customer documents**
1. **GST invoice.**
   - Paid and To Pay bilties are their own tax documents.
   - TBB (credit) customers get a **consolidated bill** for each billing cycle, listing their bilties.
   - **Any saved customer** can also get a bill for one or more Paid or To Pay bilties when they ask for an invoice. A bilty is billed to the party who pays: the consignor on Paid, the consignee on To Pay, and on TBB the party chosen on the bilty. Bilties already paid show as paid, and a bill whose bilties were all paid is marked paid from the start.
   - Bills are numbered per branch and financial year (e.g. `NL/RJT/INV/26-27/0001`) and printed with GST, bank details and a payment QR.
   - A bilty is billed only once.
   - Payments are recorded against the bill and spread over its bilties.
2. **Money receipt.** Every payment received gets a numbered, printable receipt that can be shared: from a customer at the office, against a bill, or through an agent's remittance.
3. **Delivery slip.** Printed at delivery for the receiver to sign: the bilty, packages, the receiver's name and mobile, and the To Pay amount collected.
4. **Quotation.**
   - Contents: the customer, one or more routes (from, to, rate per kg or fixed, minimum charge), the validity date and the terms.
   - Ways to send: print, PDF, WhatsApp or email.
   - Status: draft, sent, accepted, declined, or expired once the validity date has passed. Accepted and declined quotations can't be edited; an expired one can't be accepted.
   - **Create bilty from quotation** (accepted quotations only) fills in the branch, mode, route, customer as consignor and the agreed rate. The API uses the quoted rate instead of the rate master while the bilty keeps the quoted route and rate basis and its date is within the validity. An edit keeps the agreed rate. The bilty links to its quotation, and the quotation counts its bilties.
5. **Credit and debit notes** against a bilty, with a reason and the GST effect. A CA confirms the GST treatment.
   - A credit note lowers what the billed party owes (overcharged, discount, short delivery). A debit note raises it (undercharged, charges after booking).
   - Numbered per branch, financial year and kind: `NL/RJT/CN/26-27/0001` and `NL/RJT/DN/26-27/0001`. Printed on A4.
   - GST is worked out at the bilty's rate, with its supplier state and place of supply.
   - The bilty stays as issued. The note changes what is still to be paid on it, so To Pay collection, dues, reports and the bill it is on all follow. A bill shows the notes made since it was issued.
   - Credit notes can't add up to more than the bilty's total plus its debit notes.
   - A bilty with active notes can't be edited or cancelled. Cancelling a note (full money access) undoes it and keeps the number, marked cancelled.
   - The customer's ledger comes with the accounts book (3I-3).

**3I-3 Accounts book and Tally export**
1. **Ledgers:**
   - customers;
   - suppliers: agents, leaseholders and loading agents, and later truck owners;
   - cash;
   - one or more bank accounts;
   - expense and income heads, direct and indirect (an editable list);
   - TDS receivable and payable;
   - suspense.
2. **Vouchers:** receipt, payment, expense, income, contra (cash ↔ bank) and journal. Most are **created automatically** from operations: bilties, bills, payments received, agent remittances and loading payments. Manual vouchers cover the rest, e.g. office rent or fuel. Vouchers are numbered, never deleted, and corrected only by reversal.
3. **Books and reports:** day book, cash book, bank book (with simple bank reconciliation), each ledger with opening and closing balances, expenses by head, TDS register, and a trial balance.
4. **Tally export.** Masters and vouchers (sales, receipts, payments, journals) are exported as Tally XML for the CA, with a mapping from Railivo ledgers to Tally ledgers.
5. **Permissions:** a new area, *Accounts book* (View, Edit, Full). The built-in Accounts role has Full; Ops has none.
6. **Built in parts** (decision 0019).
   - **3I-3a:** ledgers, manual vouchers with reversal, day book, cash and bank books, ledger statements and the trial balance.
   - **3I-3b:** vouchers made automatically by operations, including what is already recorded.
     - **A bilty is a sale:** the billed party (a saved customer, else Walk-in customers) is debited the total; freight, other charges, output GST and round off are credited. An advance at booking is a cash receipt.
     - **Party ledgers, as in OnlineLR:** freight and GST sit in the ledger of the party who pays: the consignor on Paid, the consignee on To Pay, and on TBB the party it is billed to. Payments received on the bilty clear that same ledger. Booking saves both parties as customers, so each has their own ledger. Customer, agent and leaseholder pages have a **Ledger** button that opens their statement.
     - **Payments received:** at the office, cash (cash mode) or the bank ledger (UPI, transfer, cheque) is debited and the customer credited, with TDS to TDS receivable. By an agent, the agent owes the money until they remit it, less their service charge (an expense).
     - **Agent remittance:** cash or bank debited, agent credited. **Loading charge** (when approved): loading charges expense, owed to the loading agent; **paying them** clears it.
     - **Credit and debit notes:** freight and GST back from (or onto) the billed party.
     - **Bills** make no voucher of their own: their bilties are already sales, and payments against them are receipts.
     - **Changes:** each record's voucher is kept in step. A change reverses it and posts it again; a cancel reverses it. These vouchers can't be reversed by hand. **Bring in past records** posts anything recorded before, and is safe to run again.
     - A CA confirms this treatment before real use.
   - **3I-3c:** bank reconciliation, expenses by head, the TDS register and the Tally export.
     - **Bank reconciliation:** each bank book has "Reconcile with statement". Each entry is marked with the date the statement shows it (not before the entry's date; can be undone). The page shows the balance as per books, what the bank should show on the statement date, and what is not in the bank yet.
     - **Expenses by head:** total per expense ledger for a period, with each head's share.
     - **TDS register:** payments where the customer deducted TDS (receipt, bilty, customer, GSTIN, amount, TDS), to match with Form 26AS; the total is in TDS receivable.
     - **Tally export** (Accounts Full, audited): two XML files for a period, ledgers (masters) then vouchers, each a single Tally envelope. Ledgers use Tally's group names and their "Name in Tally" if set; debits are negative, as Tally expects. Import instructions are on the page.

**Later:**
- Road trucking: trucks and drivers with document expiry reminders, truck hire challan to the truck owner, advances and balance ("paid advice"), and transit memo. This goes with pickups (M7).
- E-way bill auto-fill and Part-B update through a GSP, once the owner chooses a provider.
- **Documents** (3H-2b): customers, agents and leaseholders each have a Documents section for PAN, GST certificate, ID proof (masked Aadhaar only), agreements, cancelled cheques and other papers, as PDF or photos up to 10 MB. Access follows the record: customers need the parties area, agents and leaseholders the masters area. Files are private and opened through expiring links. Removing one needs a reason: the person who added it on the same day, or full access to that area. Removals are audited and the file is kept.
- **Logo and letterhead** (Settings → Company): the logo prints next to the company name on every document and shared page. A letterhead image, when uploaded, replaces the printed company details at the top of bills, quotations, receipts and credit/debit notes. "Don't use" stops printing it and keeps the file.

## 6. Shipment statuses

The single list of statuses. Every screen, notification and report uses these.

```
DRAFT → CONFIRMED
CONFIRMED → PICKUP_ASSIGNED → PICKED_UP → RECEIVED_AT_ORIGIN      (pickup)
CONFIRMED → AWAITING_DROP → RECEIVED_AT_ORIGIN                   (self-drop)
RECEIVED_AT_ORIGIN → LR_GENERATED → MANIFESTED → HANDED_TO_RAIL → IN_TRANSIT
IN_TRANSIT → ARRIVED_AT_DESTINATION → RECEIVED_AT_DESTINATION
RECEIVED_AT_DESTINATION → OUT_FOR_DELIVERY → DELIVERED          (door delivery)
RECEIVED_AT_DESTINATION → READY_FOR_COLLECTION → DELIVERED      (self-collect)

Exception states (from the relevant steps): ON_HOLD, CANCELLED,
RETURN_TO_ORIGIN, RETURNED, DAMAGED, LOST
```

Each transition records the time, who made it, location and optional photos. Each one triggers the right notification to the right people.

## 7. Serviceability and capacity (how all-India launch stays honest)

- **Cities and stations**: each station (code, name, location) belongs to a city; a city can have several stations.
- **Agents**: each agent is linked to the stations they work. A station is *active* when at least one agent works it.
- **Routes**: a route is an origin station → destination station pair with a rate. A route is **bookable** when it has an active rate and an agent at both stations. Today most routes start from Rajkot (RJT), with a few return routes into Rajkot; admins add more as the network grows.
- **Pincodes** (from milestone 6, for online booking): every Indian pincode is mapped to its nearest active station, with flags for *pickup available*, *door delivery available*, and pickup charge zone.
- **Leases**: reference records of leaseholders' tenders, found through IREPS, contacts, WhatsApp groups or agents: train number, route, compartment type, lease amount, validity, contacts, and which agent connects to the leaseholder. Space on a train is confirmed by the agent when a load is booked, not tracked live. *Built (decision 0032):* a load can name its lease; **Lease space** shows the weight booked on each lease by day against its capacity (a guide, not a block); a lease load with an MR amount posts what the leaseholder is owed to their ledger.
- **When something isn't serviceable**, the customer sees why (for example "we don't serve this route yet") and the nearest alternative, not an error.

## 8. Master data (managed by admins)

Tenants · Company profile · Branches (with GSTIN) · Users and roles · Cities · Railway stations · Agents and the stations they work · Leaseholders and leases · Rates by mode (station to station for rail, city to city for road and air) · Parties (address book) and credit (TBB) customers · Business clients · Pincodes · Charge types · Transport modes and GST rates · States and union territories · Bilty numbering · Prohibited items · Cancellation and refund policy · Notification templates. See section 9a for settings.

## 9. Pricing

- **Rates are set per transport mode.** **Rail:** per kg, origin station → destination station (the current chart). **Road and air:** per kg, origin city → destination city. Rail rates cover station-to-station delivery; door delivery is an extra charge. Each route can also have a **minimum charge** and a **cost per kg** (what is paid to the agent or carrier), so margins can be reported. Both are optional.
- Ops can instead use a **fixed amount** for a bilty (section 5.8).
- Admins add and edit rates one by one in the admin panel, or **import a rate chart** by pasting it from a spreadsheet. A destination listed with several stations (e.g. "HWH/SHM") gets the same rate for each station; each can then be changed individually.
- **Chargeable weight** = actual weight **rounded up to the next whole kg**. Volumetric weight (L × B × H ÷ divisor) can be switched on later if needed.
- **Freight** = chargeable weight × rate per kg, raised to the route's minimum charge if one is set.
- **Plus extra charges** that apply: service, pickup, delivery, loading-unloading, packing, docket, insurance, hamali, other. The list of charge types is a setting.
- **Plus GST** on freight + charges, billed under the **branch's GSTIN**:
  - The **billed party** depends on the payment type: Paid → consignor, To Pay → consignee, TBB → the credit customer.
  - The billed party's **state** comes from their GSTIN (first two digits), or from their address if they have no GSTIN.
  - **Same state as the branch:** CGST + SGST (each half the rate), e.g. 2.5% + 2.5% for rail at 5%.
  - **Different state:** IGST at the full rate, e.g. 5%.
  - **Union territory without a legislature** (Andaman & Nicobar, Chandigarh, Dadra & Nagar Haveli and Daman & Diu, Ladakh, Lakshadweep): CGST + UTGST. Delhi, Puducherry and Jammu & Kashmir use SGST.
  - The **GST rate is set per mode** (rail 5%; road and air set by the admin). The state list and rates are settings. **A CA confirms rates and rules before launch.**
- **Business clients** can have their own rates or discounts. **White-label tenants** set their own rates.
- All amounts are stored in **paise** (whole numbers) and weights in **grams**, to avoid rounding errors.
- Every rate change is recorded in the audit log (old and new value, who, when). Every bilty stores the rate and charges it used, so prices can be explained later.

## 9a. Settings (all editable in the admin panel)

Each tenant has its own settings. The platform super admin can change any tenant's settings; tenant super admins change their own.

- **Company profile:** legal name, brand name and tagline, logo, PAN, phone, email, website, bank name, account number, IFSC, payment QR, jurisdiction city, bilty terms and conditions (numbered list).
- **Branches:** code (e.g. RJT), name, address, state, **GSTIN**, phone. Naad Logistics today: one branch, Rajkot, GSTIN 24HNBPK4914G2Z4.
- **Bilty numbering:** a template per tenant, for example `{TENANT}/{BRANCH}/{MODE}/{FY}/{SEQ}` → **`NL/RJT/RAIL/25-26/0001`**. The tenant code (NL), mode codes (RAIL, ROAD, AIR), sequence length and starting number are settings. Numbers run separately for each **branch + mode** and restart at 1 each **financial year (April–March)**. If the template leaves out `{FY}`, the admin is warned that numbers will repeat each year. Two people saving at the same moment can never get the same number.
- **Transport modes:** which are enabled, their codes, GST rate, and whether a train, truck or flight number is asked for.
- **Charge types:** the list ops can add to a bilty, with default amounts if any.
- **Payment types and credit cycles:** To Pay, Paid, TBB; weekly, fortnightly, monthly and two-monthly cycles.
- **Print:** copy names and order (Shipper, Consignor, Consignee, Accounts), and which sections to show.
- **States and union territories:** GST state code, and whether UTGST applies.

## 9b. Permissions (roles and access)

Each tenant controls who can do what, from **Settings → Users** and **Settings → Roles**.

- **Areas and levels.** Access is set per area, at one of four levels: **None · View · Edit · Full**. Each level includes the one before it.

| Area | View | Edit | Full (adds) |
|---|---|---|---|
| Bilties | see, print, see photos | create, edit, add photos | cancel, remove anyone's photo |
| Loads | see, print manifest | create, add bilties, update status, e-way updates; hub dispatches and receiving; enter loading charges | cancel a load or dispatch |
| Loading agent payments | see statements and balances | approve loading charges, record payments to loading agents | cancel a payment |
| Deliveries and To Pay | see | deliver, record collections | deliver without OTP, record remittances |
| Agent part payments | | | accept less from an agent than the ticked bilties add up to |
| Parties | see | add, edit | delete, credit (TBB) terms |
| Rates | see, rate lookup | add, edit | import, delete |
| Masters (stations, agents, leaseholders) | see | add, edit | delete |
| Settings (company, branches, modes, charges) | see | edit | |
| Users and roles | see | create, edit users | change roles and permissions |
| Reports | see | | export to Excel/CSV |
| Tasks | see own | create and assign | see and edit everyone's |
| Audit log | | | see |

- **Roles are editable templates.** Every tenant starts with ready-made roles (Super admin, Admin, Operations, Accounts, Agent, Station staff), and can edit them or add its own (e.g. "Booking clerk"). A user has one role.
- **Per-user overrides.** A user's page can switch to "Customise for this user" and change individual areas. The page always shows what the person can actually do.
- **Branch limits.** A user can be limited to some branches; they then only see and create bilties, loads and reports for those branches. Empty means all branches.
- **Agents** keep their station-based access (section 5.5); their role sets which agent actions they may take.
- **Safety rules.** Super admin always has full access to everything and can't be edited or locked out; there is always at least one active super admin; nobody can raise their own access. Permission changes take effect at once (the person is signed out everywhere) and are recorded in the audit log.
- Permissions are checked **in the API** on every request; the menu and buttons only hide what a person can't use.

## 9c. Office tasks and reports

**Tasks.** Each person's home page shows **My tasks**, overdue first.
- **Automatic tasks**, worked out from the data: enter train number; update e-way bills; arrived but not received; bilties waiting over a day for a load; loads still being prepared after a day; deliveries waiting more than the station's limit; To Pay not yet collected; agent money overdue for remittance; TBB bills due; bilties above the e-way bill limit without an e-way bill; loads without an MR; booked routes with no rate in the master; hub dispatches not received; bilties at a hub not yet loaded; loading charges waiting for approval; bilties waiting for a manager's approval of their price or of going over the customer's credit limit (Admin role by default, decisions 0031, 0059); requirements not yet assigned, not answered by the leaseholder, or not booked (decisions 0036, 0042); claims open more than three days, for an admin to settle or reject (decision 0051); bilties on hold over a day (not waiting for a price approval) and returns not completed in five days (decision 0054); customer wallets below zero for three days, and agents at their To Pay limit (decision 0071); POD photo missing where the station requires it.
- **Manual tasks**: a title, notes, who it's assigned to, a due date and an optional repeat (daily, weekly, monthly), optionally linked to a bilty, load, party or agent. Marking a repeating task done creates the next one. Examples: day-end cash tally, call agents for remittances.
- **Morning digest** (decision 0034): when Settings → Notifications has it on, everyone in the office with a mobile on their login and at least one open task gets one message a day at the chosen hour (6 to 11 am): how many tasks are open, overdue and due today, with a link to the list.

**Reports.** Every report filters by date range, branch, mode, station, party and agent (where they apply), shows totals, and exports to **Excel and CSV**. A report never recalculates an issued bilty; it reads the stored numbers.

| Group | Reports |
|---|---|
| Dashboard | Today and this month: bilties and revenue, To Pay due, loads moving, deliveries pending, overdue tasks; requests waiting and unanswered by partners, and requests booked in 30 days with how many came online |
| Bookings | Bilty register; bookings by day / month / branch / mode; by route and station; by party (consignor, consignee, billing party); cancelled bilties; charges breakdown (hamali, packing, etc.) |
| Money | Day book (all receipts by mode); To Pay outstanding; collections by agent; agent balance and remittance statement; TBB outstanding with ageing (0–30, 31–60, 61–90, 90+ days); party ledger |
| GST | GST sales register (GSTR-1-ready: B2B, B2C, HSN/SAC summary); tax summary by rate and state (CGST/SGST, IGST, UTGST) |
| Operations | Load register; in-transit bilties; arrived not received; deliveries pending with ageing; transit time by route; e-way bill compliance; claims register (decision 0051) |
| Agents and leaseholders | Agent work log (every status update; the basis for paying agents); agent performance (time to load, receive, deliver); loads and MR amounts by leaseholder |
| Hubs | Sent to hubs (on the way, at the hub, not loaded, with waiting time); hub loading register (loads from each hub, trains, booking type); loading charges by agent, type and period; loading agent statement and payments |
| Margin | Freight earned against MR cost and loading charges, per load and per route |
| Control | Audit log (who did what, when); login history |

## 9d. Customisation studio (milestone 3F)

Everything a tenant may want to differ is set up in the admin screens, never in code. Super admins can do this for any tenant; tenant admins for their own company (permission: settings).

- **Custom fields** on bilties, parties, loads, agents, stations, leaseholders and deliveries. Types: text, long text, number, money, weight, date, yes/no, dropdown (single or multiple), phone, email, and **formula** (calculated from other fields, e.g. `declared_value * 0.002`). Each field can be required, read-only, have a default, and be **shown or required only when a condition holds** (e.g. "mode is Air", "payment is TBB", "declared value over ₹50,000"). Fields can appear on forms, list columns, prints, filters and reports.
  *Built in 3F-1 (decision 0014):* Settings → Custom fields for bilties, customers, loads, agents, stations and leaseholders, with every type above, default, help text, always-required, show-when and required-when conditions, and formulas. Fields show on forms and detail pages; bilty fields can also go on the print and as bilty register columns. Fields on deliveries, read-only fields, list columns and filters come with the form and report builders (3F-4).
- **Formula charges:** a charge type can be calculated, e.g. "Insurance = 0.2% of declared value, minimum ₹50", "Hamali = ₹5 × packages", "Door delivery = ₹100 if delivery is Door". Calculated charges are stored on the bilty when it is issued, like every other amount.
  *Built in 3F-2:* Settings → Charge types gives each charge an optional calculation.
  - **Formula** in rupees from the bilty's fields: mode, payment and delivery type, risk, packages, actual and chargeable weight (kg), goods value and freight (₹), origin, destination, branch.
  - **Minimum and maximum.**
  - **"Add it to bilties by itself"**, always or only when a condition holds.
  - **"Ops may change the worked-out amount"**, on or off.
  - The bilty form works charges out live with the same shared `applyChargeRules` the API uses; the API is the authority. Automatic charges add themselves and drop off when their condition stops holding. A changed amount is kept (and marked) only where allowed.
  - Formulas and conditions are checked when the charge type is saved, and run only in the safe calculator.
- **Workflow rules per status step:** for each step of the status sequence, the fields that must be filled, a checklist to tick, who may do it (roles), and conditions (e.g. "Loaded needs the PWB number", "Delivered needs a photo at stations requiring proof"). Tenants can also add their own **sub-steps** inside a status (e.g. "Packed", "Weighed") without changing the core sequence.
  *Built in 3F-3 (decision 0020):* Settings → Workflow.
  - **Rules** for a step: who they apply to (office, agents or both), **only when** a condition holds, a **check** that must hold with the company's own message (e.g. `pwb_number != ''` → "Enter the PWB number before marking loaded"), a **checklist** to tick, and **roles** allowed to make the step. Checks can use the bilty, its load (train, PWB, MR), the delivery receiver, photo counts and the company's bilty custom fields.
  - Rules are checked in one place, `ShipmentEventsService.transition`, for every step a person makes; a refused step is rolled back whole. System steps are never blocked.
  - Checklists show on the screens that make the step (load steps and deliveries, office and agent), so they can be set only for those steps.
  - **Sub-steps** per status are marked done on the bilty page and recorded in its history, once per visit to the status.
  - A rule or sub-step can be switched off without deleting it; changes are audited.
- **Task rules:** "when [event] and [condition], create a task for [role or person], due in [time], repeating [daily / weekly / monthly]". The built-in automatic tasks become editable rules (section 9c).
- **Form, print and report builders:** show, hide, rename and reorder fields on forms; design the bilty and manifest prints (which sections, columns, copies, terms); build reports by choosing columns, filters and grouping, and save them.
  *Built in 3F-4a (decision 0021): saved reports.* Any report in the catalogue has "Customise and save".
  - **Columns:** show or hide, rename and reorder.
  - **Rows:** "only rows where" a condition holds, on the report's columns (money in ₹, weight in kg).
  - **Grouping:** by any text or date column (a date by day or month), with a count and totals.
  - **Sorting**, and the report's own filters with a **rolling period** (today, yesterday, this or last month, this or last financial year) or fixed dates.
  - Saved reports are private to their owner unless shared with everyone who can see the base report. Sharing, and changing someone else's shared report, needs full access to reports.
  - They open from Reports → Saved reports, can be shown for other dates, and download to Excel or CSV exactly as shown (audited). One shared `applyReportLayout` shapes the page and the file.
  *Built in 3F-4b (decision 0022): print designer.* Settings → Print designer.
  - **Bilty:**
    - the order of its sections, and which optional ones print;
    - its own headings (e.g. "G.R. No." for "L.R. No.");
    - details to leave off (PAN, booking time, tagline, risk, insurance, remarks, own fields, amount in words, bank, terms, jurisdiction, payment QR, signature);
    - a note on every copy, text size, and one or two copies per A4 sheet.
  - **Load manifest:** title, columns (show, rename, reorder, including the hub dispatch), which details print, signature boxes, a note and text size.
  - **Protected:** what a tax document must carry (company heading, GSTIN and bilty number, the parties, goods with charges and GST, and the manifest's bilty numbers) can be moved but never left off, and amounts always come from the bilty.
  - Layouts apply to printed bilties and shared links. "Back to standard print" clears the design.
  *Built in 3F-4c (decision 0023): form layout.* Settings → Form layout shapes the bilty form.
  - **Sections:** order and names.
  - **Optional fields:** hide, rename or make **required**. The fields are vehicle number, the parties' GSTIN, mobile and address, delivery address, packing, contents, advance, invoice number and date, declared value, e-way bill and remarks.
  - **New bilties start with** a chosen mode, payment, delivery and risk.
  - **Required fields are checked by the API** on every bilty saved, also on edits, and reported on the field.
  - **Never hidden:** what every bilty needs (route, parties' names, packages, weight, rate). A hidden field keeps any value a bilty already has.
  - "Back to standard form" clears the layout.
  - Still to come with later milestones: layouts for other forms, read-only custom fields, and custom fields as list columns and filters.
- **Protected (never customisable):** GST calculation, money totals and rounding, bilty numbering rules, the core status sequence and its allowed moves, tenant separation, audit logging. Custom rules add to these and can never override them, so tax invoices and accounts stay correct.
- **Safety:** formulas run in a restricted calculator (numbers, fields, + − × ÷, min, max, round, if), never as code. Every change to fields, rules and layouts is audited, and a tenant can switch a rule off without deleting it.

## 10. Technical structure

One repository (monorepo). TypeScript everywhere.

```
railivo/
├─ apps/
│  ├─ api/        NestJS backend: all business rules and the only thing that touches the database
│  │              (database schema and migrations in apps/api/prisma)
│  ├─ web/        Next.js: public website, customer and business portal, admin and ops panel
│  ├─ mobile/     Expo (React Native): Railivo customer app, Android + iOS        (from M8)
│  └─ partner/    Expo (React Native): Railivo Partner app (driver, agent and station staff) (from M7)
├─ packages/
│  ├─ shared/     Types, validation, shipment statuses, pricing calculator: used by every app
│  ├─ api-client/ Typed client the apps use to call the API                        (from M7)
│  └─ ui/         Shared design tokens (colours, type, spacing)                     (from M7)
├─ tools/dev-db/  Local PostgreSQL for development
├─ docs/          This plan, workflows, decisions
└─ CLAUDE.md      Conventions every build session follows
```

Folders marked "from Mx" are created when that milestone starts. See `docs/decisions/0001-stack-and-structure.md`.

**Key building blocks** (final choices recorded in `docs/decisions/` during Milestone 0):

| Need | Proposed |
|---|---|
| Database | PostgreSQL |
| Background jobs (notifications, auto-cancellation, reports) | Redis + BullMQ |
| Login | Phone number + OTP for customers and partners; email + password + 2FA for admins |
| Payments | Razorpay or Cashfree (UPI, cards, netbanking, refunds, payouts) |
| SMS / WhatsApp | MSG91 or Gupshup for SMS (DLT-registered templates); WhatsApp Business API |
| Maps and addresses | Google Maps or Mappls (MapmyIndia) |
| Files (photos, LR PDFs, invoices) | S3-compatible storage |
| Hosting | Cloud in an Indian region (e.g. AWS Mumbai), for speed and data-localisation rules on payments |
| Monitoring | Error tracking + uptime alerts |

## 11. How we work (the workflow)

- **Three environments**: *local* (this PC), *staging* (test server, fake payments), *production* (real customers).
- **Every change** goes on its own branch, then a pull request on GitHub with automated checks (type-check, lint, tests), then merged to `main`, then auto-deployed to staging.
- **Production releases** are deliberate: you approve on staging, we tag a version, and it deploys to production.
- **Tests that matter most**: pricing, status transitions, payments and refunds. These have automated tests before any screen is built on them.
- **Definition of done** for any feature: works on staging, has tests for its rules, follows `CLAUDE.md`, and this plan is updated if behaviour changed.
- **Every milestone ends with a demo** on staging. You try the actual flows and approve or send back.

## 12. Milestones

Each milestone is usable on its own. **Naad starts real operations on Railivo after milestone 5**; public online booking follows in milestone 6.

| # | Milestone | You can… at the end |
|---|---|---|
| 0 | **Foundation** | Log in to an empty admin panel on staging; code checks run on every change |
| 1 | **Masters and rates** | Manage cities, stations, agents, leaseholders and leases; add and edit station-to-station rates; import your rate chart; look up the rate and freight between any two stations |
| 2A | **Settings and bilty** | Edit company profile, branches, numbering, modes and GST, charge types; add rates by mode; keep an address book of parties and credit (TBB) customers; create a bilty (rail, road or air) with rate from the master or a fixed amount, extra charges, automatic GST and branch-wise numbering; print four copies |
| 3A | **Staff and agent logins** | Create staff and agent accounts; agents see only their stations; change password |
| 3B | **Loads and tracking** | **Loads** with train number, leaseholder, agents and printable manifest; e-way bill update reminders; **status updates** by ops and agents (loaded → in transit → arrived → received); status history on each bilty; ops task lists; **public tracking page** (LR number + mobile) |
| 3C | **Permissions** | Editable roles with None / View / Edit / Full per area; per-user overrides; branch limits; enforced in the API (section 9b) |
| 3D | **Delivery and money** | **Delivery** with optional proof per station and office override; **To Pay collections** (customer direct or via agent, agent's service charge); remittances and agent balances; train-tracking provider chosen and connected (manual status until then) |
| 3E | **Reports, dashboard and office tasks** | Every report in section 9c with Excel/CSV export (done); dashboard with live figures; office tasks: manual tasks with assignment, due dates and repeats, and automatic tasks from **editable task rules** |
| 3F | **Customisation studio** | Custom fields with types, formulas and conditions; formula charges; workflow rules and sub-steps per status; form, print and report builders (section 9d) |
| 3G | **Loading through hubs** | Loading hubs; hub dispatches with print; received at hub; hub loads by lease or railway booking; loading charges with approval; loading agent statements and payments; "Sent to hubs" follow-up, reports and task rules (section 5.5a) |
| 3H | **Photos and POD** | Parcel photos on bilties from ops and agents (phone camera); photo gallery; POD photos at delivery with a per-station requirement; Cloudflare R2 storage (section 5.10) |
| 3I | **Office essentials** | Bilty extras (goods lines with HSN, demurrage, TDS, round-off, hide freight, copy, share, FY switch); GST invoices and TBB bills, money receipts, delivery slips, quotations, credit and debit notes; accounts book (cash, bank, expenses, TDS, ledgers, trial balance) with Tally export (section 5.11) |
| 4 | **Customer notifications** | WhatsApp at every step with SMS and voice-call fallback; editable templates (English, Hindi); **OTP-based delivery**; message log on each bilty. Needs the owner's WhatsApp Business verification, DLT registration and provider accounts |
| 5 | **Go-live** | Paid hosting in India with daily backups and monitoring; security review; CA confirms GST; privacy policy and terms; staff training; **Naad issues real bilties on Railivo** |
| 6 | **Online booking** | Customers get a quote from pincodes, book and pay on the website; the booking becomes a bilty |
| 7 | **First mile + Partner app** | Pickup drivers, self-drop by QR, origin receiving and re-weighing; Partner app (Android/iOS) for drivers and agents |
| 8 | **Customer mobile app** | Do everything from the Railivo app that the website does |
| 9 | **Business clients and settlements** | Company accounts, wallets for agents and customers (built early, decision 0067), credit limits (built early: a TBB bilty over the limit is held for a manager, decision 0059), bulk upload (portal CSV booking built early, decision 0055), TBB invoicing on each customer's cycle, booking API; agent and driver earnings (built early: each company's own commission rules, earned on delivery, decision 0061; agents see theirs, decision 0064; paid out through the accounts book, decision 0065), payouts and statements (agents pay leaseholders; MRs tracked); margin reports |
| 10 | **White-label** | The platform super admin creates and manages tenants (logistics companies that buy Railivo); each gets its own brand, domain, settings, rates and customers; branded app builds; subscriptions. *Started:* plans, each company's plan and status, plan limits, and the Platform area (decision 0072); company wallets and the monthly charge (decision 0073); sign-up with platform approval, a 14-day trial, and sign-in by company code (decision 0074); features by plan (decision 0075); own brand and web address (decision 0076); 18% GST and tax invoices on subscription charges (decision 0077); companies pay their wallet online with Razorpay (decision 0078); sign-in emails through ZeptoMail (decision 0079) |

Done: milestones 0, 1 and 2A (2026-10-18); 3A staff and agent logins, 3B loads and tracking, 3C permissions (2026-10-19); 3D delivery and money, 3E reports, dashboard and office tasks (2026-10-20; train-tracking provider still to choose). 3F-1 custom fields (2026-10-20). 3G hubs, dispatches, loading charges and statements (2026-10-21). 3I-1 bilty extras: goods lines with HSN, round-off, TDS, hidden amounts, copy, demurrage, FY switch (2026-10-21). Share links and "send to agent" (2026-10-21, decision 0017). 3I-2 money receipts, delivery slips, bills for any customer, quotations, and credit and debit notes (2026-10-21). 3H-1 photos on bilties and loads, gallery, photos on shared links (2026-10-21, decision 0018). Marking stickers with layouts each company designs (2026-10-21). 3H-2a agent photos and required POD photos, 3H-2b documents and logo/letterhead (2026-10-22). 3I-3a accounts book: ledgers, vouchers, books, trial balance, 3I-3b vouchers from operations, and 3I-3c bank reconciliation, expenses, TDS register and Tally export (2026-10-22, decision 0019). Party ledgers confirmed the OnlineLR way, 3F-2 formula charges, and 3F-3 workflow rules and sub-steps (2026-10-22, decision 0020). 3F-4a saved reports (2026-10-22, decision 0021). 3F-4b print designer (2026-10-22, decision 0022). 3F-4c bilty form layout (2026-10-25, decision 0023); milestone 3F done. 4a notification engine with templates and message log (2026-11-05, decision 0024). 4b delivery codes (2026-11-05, decision 0025). Next (v8): 4c connects a WhatsApp/SMS/voice provider once the owner's accounts exist; meanwhile milestone 5 go-live preparation. The order after 2A was changed on 2026-10-19 so Naad can run its daily rail operations on Railivo before online booking (v4).

## 13. Compliance checklist (confirm with CA / lawyer before launch)

- Railivo's legal role and liability as an aggregator booking through leaseholders under railway parcel rules.
- LR / consignment note format, terms and conditions, liability limits.
- GST registration, rates, invoice format; e-invoicing if turnover requires it.
- E-way bills for consignments above the value threshold, and who generates them.
- Prohibited and restricted items (railway rules plus Railivo policy).
- Insurance product for declared-value cover.
- Privacy policy and consent under the Digital Personal Data Protection Act.
- SMS sender ID and template registration (DLT).
- Payment gateway KYC; agent and leaseholder KYC (PAN, GSTIN, bank details).

## 14. Open questions for the owner

**Answered (2026-10-18):**
- Warehouses are station parcel offices run by agents.
- Leaseholders are found through IREPS, contacts, WhatsApp groups and agents, and are paid through agents.
- Rates are ₹ per kg, station to station, imported through the admin panel.
- Railivo is a product of Naad Logistics (tenant #1) and is also sold to other companies.
- Bilty numbers run per branch and mode, restart each financial year, and use an editable format (e.g. `NL/RJT/RAIL/25-26/0001`).
- Payment types are To Pay, Paid and TBB, with weekly, fortnightly, monthly and two-monthly cycles.
- Rail GST is 5%: CGST + SGST within the state, IGST across states, UTGST for union territories.
- Extra charges are service, pickup, delivery, loading-unloading, packing, docket, insurance, hamali and other.
- Four copies are printed: Shipper, Consignor, Consignee and Accounts.
- There is one branch today: Rajkot (GSTIN 24HNBPK4914G2Z4).

**Answered (2026-10-19):** loading is confirmed by the leaseholder (when dealing directly) or the agent who loaded; Naad sometimes prepares manifests and e-way bill updates for a leaseholder based elsewhere; ops and agents both update statuses, and agents are paid for this work; To Pay is paid to Naad directly or collected by the agent, who deducts a service charge and remits the rest; proof of delivery is optional and varies by station; customers are updated at every step on WhatsApp, with SMS or automated calls as fallback, and deliveries use an OTP; bilty numbers include the year (`NL/RJT/RAIL/26-27/0001`). Also: the agent's service charge varies each time; only ops and admins may confirm a delivery without OTP, after speaking to the agent and customer; proof of delivery is set per station; a paid train-tracking provider is acceptable; Naad's existing WhatsApp Business number will be used.

**Still open:**
1. **GST on road and air:** which rates to use? (Assumed: set by the admin before use; rail 5%.)
2. **Are extra charges taxed** at the same GST rate as freight? (Assumed: yes, as one supply. CA to confirm.)
3. **Chart rates and GST:** do chart rates include GST, or is it added on top? (Assumed: added on top.)
4. **Minimum charge:** is there a minimum per bilty? (Assumed: none unless set per route.)
5. **Weight rounding:** round up to the next kg? (Assumed: yes.)
6. **Cost rates** per route, for margin reports. (Optional; can be added later.)
7. **Ahmedabad (ADI)** rail rates, and **Bandra (BDTS)**, which is blank in the chart.
8. **Drivers:** your own staff, agents' people, or a delivery partner (e.g. Porter, Shadowfax)?
9. **Payment for business clients:** prepaid wallet, credit, or both?
10. **Languages:** English and Hindi at launch? Others?
11. **Brand:** logo and colours for railivo.com, and Naad Logistics' logo for its bilties.
12. **The number printed at the bottom of the current LR** ("5,867,190"): not known, so not reproduced unless needed.
