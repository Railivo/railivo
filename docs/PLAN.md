# Railivo: Product & Build Plan

Status: **v2 for owner review** · Last updated: 2026-10-18

This is the single source of truth for what Railivo is, how it works, and the order we build it in. If something in the code disagrees with this document, one of them is wrong and we fix it. Changes to this plan are made here first, then in code.

**What changed in v2** (from the owner's answers on 2026-10-18): railway stations with agents replace Railivo warehouses; rates are per kg, set per origin station → destination station; ops can create a **bilty** (LR) with the rate filled in from the rate master (new section 5.8); leases are reference records rather than live capacity; Railivo pays agents, who pay leaseholders.

---

## 1. What Railivo is

Railivo lets anyone in India book a railway parcel online in a few clicks. The customer chooses **doorstep pickup** or **self-drop at the origin station's parcel office**. Railivo issues its own **LR, also called a bilty (consignment note)**, books the shipment on rail through **leaseholders** (wagons and parcel space held on government tenders), and uses its **agent network** to handle it at origin and destination stations.

There are no Railivo warehouses: **each railway station's parcel office acts as the warehouse**, and the agent who works that station keeps the goods safe. One city can have several stations (for example Kolkata: Howrah HWH, Shalimar SHM, Santragachi SRC, Sankrail yard).

The same platform serves customers, businesses (courier, cargo and freight-forwarding companies), agents, leaseholders, drivers and Railivo staff. Later, partners can run it as their own brand (**white-label**).

## 2. Why the last attempt failed, and how this plan prevents it

The workflow and structure weren't clear enough to finish and release. This plan addresses that in four ways:

1. **Workflows first.** Every flow (booking, pickup, LR, rail movement, delivery, refunds) is written step by step in section 5 before it's coded. The shipment has one defined list of statuses and allowed transitions (section 6). Code cannot move a shipment to a state the plan doesn't allow.
2. **Fixed structure.** One repository, one folder layout (section 10), one set of conventions written in `CLAUDE.md`. Every feature goes in a known place.
3. **Releasable milestones.** The build is split into milestones (section 12). Each ends with something working on a test server that you check and approve. No milestone starts until the previous one is approved.
4. **Decisions are recorded.** Important choices go in `docs/decisions/` with the reason, so we don't revisit them by accident.

## 3. Principles

- **The core flow never breaks.** Book, pay, pick up, LR, rail, deliver. Money and statuses must always be correct. Features come second.
- **All-India from day one, honest about coverage.** Anyone in any pincode can get a quote. What they can book depends on serviceability (section 7), which you control from the admin panel.
- **Multi-tenant from day one.** Every record belongs to a tenant (Railivo, or later a white-label partner), so white-label needs no rebuild.
- **Configure, don't hard-code.** Rates, routes, serviceability, charges and taxes are data that admins edit, not code.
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
| **Railivo admin and ops** | Web admin | Manage masters (section 8) and rates, create bilties for walk-in, phone and agent bookings, assignments, exceptions, refunds, payouts, reports |
| **White-label partner** (later) | Their branded web and app | Same as Railivo admin, for their own customers and brand |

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
1. Ops groups parcels for the same route into a **load** (manifest) and assigns it to a train and departure date, through the agent who works with that train's leaseholder.
2. The agent hands the load to the leaseholder at the origin station.
3. The agent confirms **loading**. The railway's parcel way bill (PWB) reference and the leaseholder's **Money Receipt (MR)** are recorded against the load.
4. Status: **in transit**, with expected arrival from the train schedule.
5. At destination, the destination agent confirms **unloading** and holds the parcels safely at the parcel office, scanning each one in.

**Who pays whom:** Railivo pays the agent; the agent pays the leaseholder; the leaseholder pays Railways (deposits and per-trip charges) and receives the MR.

### 5.6 Last mile: delivery
1. Delivery to the receiver's door by an assigned driver, or **self-collection** from the destination agent at the station. This is chosen at booking.
2. Proof of delivery: receiver OTP, photo, and signature or name.
3. Booking is **delivered** and closed. Customer can rate the service.

### 5.7 Exceptions (built in from the start, not added later)
- **Cancellation** before pickup: full or partial refund according to the cancellation policy.
- **Weight or contents mismatch**: hold, then notify the customer, then pay the difference or return.
- **Missed train or delay**: re-assign to the next available lease and update the customer's estimate.
- **Damage, shortage or loss**: claim raised with photos. Ops investigates and settles against insurance or liability rules.
- **Undeliverable**: retry, hold with the destination agent, or return to sender (RTO) with charges.

### 5.8 Bilty created by ops (walk-in, phone and agent bookings)
How most shipments are booked today. Uses the same bilty, statuses and rates as online bookings.
1. Ops opens **New bilty** and picks the **From station** and **To station** (search by code or name, e.g. "RJT" or "Rajkot").
2. The **rate per kg for that station pair fills in from the rate master** (section 9). If there's no rate for the pair, the bilty can't be saved until an admin adds one.
3. Ops enters sender and receiver (name, phone, address), number of packages, description, actual weight, declared value and payment mode (paid now or to-pay at destination).
4. The system shows the calculation live: chargeable weight × rate per kg = freight (raised to the route's minimum charge if one is set), plus any other charges and GST.
5. On save, a **bilty number** is issued and the bilty stores a **copy of the rate and charges used**, so changing the rate master later never changes an existing bilty.
6. Ops prints the bilty (sender, agent and receiver copies) or shares it as a PDF.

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
- **Pincodes** (from M2, for online booking): every Indian pincode is mapped to its nearest active station, with flags for *pickup available*, *door delivery available*, and pickup charge zone.
- **Leases**: reference records of leaseholders' tenders, found through IREPS, contacts, WhatsApp groups or agents: train number, route, compartment type, lease amount, validity, contacts, and which agent connects to the leaseholder. Space on a train is confirmed by the agent when a load is booked, not tracked live.
- **When something isn't serviceable**, the customer sees why (for example "we don't serve this route yet") and the nearest alternative, not an error.

## 8. Master data (managed by admins)

Tenants · Users and roles · Cities · Railway stations · Agents and the stations they work · Leaseholders and leases · Station-to-station rates · Business clients · Pincodes · Charges (pickup, door delivery, packing, insurance, handling) · Taxes · Prohibited items · Cancellation and refund policy · Notification templates.

## 9. Pricing

- **Rates are per kg, set per origin station → destination station.** The rate covers station-to-station delivery (the receiver collects at the destination station). Each route can also have a **minimum charge** and a **cost per kg** (what Railivo pays the agent), so margins can be reported. Both are optional.
- Admins add and edit rates one by one in the admin panel, or **import a rate chart** by pasting it from a spreadsheet. A destination listed with several stations (e.g. "HWH/SHM") gets the same rate for each station; each can then be changed individually.
- **Chargeable weight** = actual weight **rounded up to the next whole kg**. Volumetric weight (L × B × H ÷ divisor) can be switched on later if needed.
- **Freight** = chargeable weight × rate per kg, raised to the route's minimum charge if one is set.
- **Plus**: pickup charge (by zone), door delivery charge, packing, insurance (percentage of declared value, optional), handling.
- **Plus GST** on the taxable amount, invoiced with Railivo's GSTIN. A CA confirms rates and rules.
- **Business clients** can have their own rates or discounts. **White-label tenants** have their own rates with a markup on Railivo's cost.
- All amounts are stored in **paise** (whole numbers) and weights in **grams**, to avoid rounding errors.
- Every rate change is recorded in the audit log (old and new value, who, when). Every bilty stores the rate and charges it used, so prices can be explained later.

## 10. Technical structure

One repository (monorepo). TypeScript everywhere.

```
railivo/
├─ apps/
│  ├─ api/        NestJS backend: all business rules and the only thing that touches the database
│  │              (database schema and migrations in apps/api/prisma)
│  ├─ web/        Next.js: public website, customer and business portal, admin and ops panel
│  ├─ mobile/     Expo (React Native): Railivo customer app, Android + iOS        (from M6)
│  └─ partner/    Expo (React Native): Railivo Partner app (driver, agent and station staff) (from M3)
├─ packages/
│  ├─ shared/     Types, validation, shipment statuses, pricing calculator: used by every app
│  ├─ api-client/ Typed client the apps use to call the API                        (from M2)
│  └─ ui/         Shared design tokens (colours, type, spacing)                     (from M3)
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

Each milestone is usable on its own. Public launch happens after **Milestone 7**.

| # | Milestone | You can… at the end |
|---|---|---|
| 0 | **Foundation** | Log in to an empty admin panel on staging; code checks run on every change |
| 1 | **Masters and rates** | Manage cities, stations, agents, leaseholders and leases; add and edit station-to-station rates; import your rate chart; look up the rate and freight between any two stations |
| 2 | **Bilty and online booking** | Ops creates a bilty with the rate filled in from the master and prints it; customers get a quote from pincodes, book and pay (test mode) on the website |
| 3 | **First mile + Partner app** | Assign a driver; driver picks up with OTP in the Partner app; self-drop by QR; origin agent receives and re-weighs; bilty finalised |
| 4 | **Rail movement** | Create loads, assign to trains through agents; agents confirm loading (PWB and MR recorded), transit, unloading |
| 5 | **Last mile + exceptions** | Door delivery or self-collect with proof of delivery; cancellations, refunds, holds, claims, returns |
| 6 | **Customer mobile app** | Do everything from the Railivo app that the website does |
| 7 | **Launch readiness** | Invoices and GST reports, notifications polished, security review, load testing, production go-live |
| 8 | **Business clients** | Company accounts with team logins, credit limits, bulk upload, monthly invoicing, booking API |
| 9 | **Settlements** | Agent and driver earnings, payouts and statements (agents pay leaseholders; MRs tracked); margin reports; business dashboards |
| 10 | **White-label** | A partner gets their own brand, domain, rate cards and customers; branded app builds |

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

**Answered (2026-10-18):** warehouses are station parcel offices run by agents; leaseholders are found through IREPS, contacts, WhatsApp groups and agents, and are paid through agents; rates are ₹ per kg, station to station, with the current chart (mostly from Rajkot) imported through the admin panel.

**Still open:**
1. **GST:** Do the chart rates include GST, or is GST added on top? (Assumed: added on top.)
2. **Minimum charge:** Is there a minimum charge or minimum weight per bilty? (Assumed: none unless set per route.)
3. **Weight rounding:** Do you round weight up to the next kg? (Assumed: yes.)
4. **Cost rates:** What you pay the agent per kg on each route, for margin reports. (Optional; can be added later.)
5. **Ahmedabad (ADI):** Separate rates from Rajkot's, or the same? (Until answered, ADI routes are added when you enter them.)
6. **Bandra (BDTS):** The chart has no rate. Same as Mumbai Central (₹15)? (Skipped on import until set.)
7. **Destination side:** Door delivery at destination, or self-collect only? Where?
8. **Pickup and door delivery charges:** How much?
9. **Drivers:** Your own staff, agents' people, or a delivery partner (e.g. Porter, Shadowfax)?
10. **Payment modes on a bilty:** Paid at booking, to-pay at destination, billed monthly to the sender: which do you use?
11. **Bilty format:** A photo of your current bilty would help match its layout and number format.
12. **Payment for business clients:** Prepaid wallet, credit with monthly billing, or both?
13. **Languages:** English and Hindi at launch? Others?
14. **Brand:** Logo and colours for the website.
