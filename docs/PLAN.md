# Railivo: Product & Build Plan

Status: **Draft v1 for owner review** · Last updated: 2026-10-13

This is the single source of truth for what Railivo is, how it works, and the order we build it in. If something in the code disagrees with this document, one of them is wrong and we fix it. Changes to this plan are made here first, then in code.

---

## 1. What Railivo is

Railivo lets anyone in India book a railway parcel online in a few clicks. The customer chooses **doorstep pickup** or **self-drop at a Railivo warehouse**. Railivo issues its own **LR (consignment note)**, books the shipment on rail through its **leaseholders** (wagons and parcel space held on government tenders), and uses its **agent network** to handle it at origin and destination stations.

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
| **Pickup driver** | Partner app | See assigned pickups, navigate, verify parcel, take photos, collect with OTP, hand over at warehouse |
| **Warehouse staff** | Partner app + web | Receive parcels, weigh and measure, label, confirm LR, group into loads, dispatch to station, receive at destination |
| **Agent** | Partner app + web | Handle loads at stations: hand over to leaseholder, confirm loading, receive at destination, arrange delivery |
| **Leaseholder** | Partner app + web | Publish capacity on their trains, accept loads, confirm loading and unloading, see settlements |
| **Railivo admin and ops** | Web admin | Manage masters (section 8), rates, serviceability, assignments, exceptions, refunds, payouts, reports |
| **White-label partner** (later) | Their branded web and app | Same as Railivo admin, for their own customers and brand |

**Two mobile apps, not seven:**
- **Railivo app** for customers and business clients.
- **Railivo Partner app** for drivers, warehouse staff, agents and leaseholders. After login, each person sees only the screens for their role.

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
4. Driver hands it over at the origin warehouse, which scans and accepts it.

### 5.3 First mile: self-drop
1. Customer gets the warehouse address, hours and a drop QR code.
2. Warehouse staff scan the QR, verify the parcel and accept it.
3. If the customer doesn't drop it within N days (configurable), the booking is flagged for follow-up or auto-cancellation.

### 5.4 Origin warehouse and LR
1. Staff weigh and measure. If the chargeable weight exceeds what was booked by more than the tolerance, the customer is asked to pay the difference before dispatch. They're notified with photos and a payment link.
2. **The LR is generated** with a Railivo LR number, final weight and charges. The customer can download it.
3. Parcels get Railivo labels with barcode or QR.

### 5.5 Rail movement
1. Ops groups parcels for the same lane into a **load** (manifest) and assigns it to a leaseholder's train and departure date, within that lease's capacity.
2. Warehouse dispatches the load to the origin station. The agent hands it to the leaseholder.
3. Leaseholder or agent confirms **loading**. The railway's parcel way bill (PWB) reference is recorded against the load.
4. Status: **in transit**, with expected arrival from the train schedule.
5. At destination, the agent confirms **unloading** and moves the load to the destination warehouse, which scans each parcel in.

### 5.6 Last mile: delivery
1. Delivery to the receiver's door by an assigned driver, or **self-collection** at the destination warehouse. This is chosen at booking.
2. Proof of delivery: receiver OTP, photo, and signature or name.
3. Booking is **delivered** and closed. Customer can rate the service.

### 5.7 Exceptions (built in from the start, not added later)
- **Cancellation** before pickup: full or partial refund according to the cancellation policy.
- **Weight or contents mismatch**: hold, then notify the customer, then pay the difference or return.
- **Missed train or delay**: re-assign to the next available lease and update the customer's estimate.
- **Damage, shortage or loss**: claim raised with photos. Ops investigates and settles against insurance or liability rules.
- **Undeliverable**: retry, hold at warehouse, or return to sender (RTO) with charges.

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

- **Pincodes**: every Indian pincode is loaded. Each is mapped to its nearest warehouse and station, with flags for *pickup available*, *door delivery available*, and pickup charge zone.
- **Lanes**: a lane is origin station to destination station. A lane is bookable only when at least one active lease runs on it.
- **Leases**: a leaseholder's tender. Train number, wagon or compartment type, stations covered, capacity (kg), running days and validity dates. Admins update these when tenders change.
- **Capacity**: each departure has a capacity. Loads assigned to it reduce what's left. When full, bookings move to the next departure, and the estimate updates.
- **When something isn't serviceable**, the customer sees why (for example "self-drop only in your area") and the nearest alternative, not an error.

## 8. Master data (managed by admins)

Tenants · Users and roles · Organisations (business clients, agents, leaseholders) · Pincodes · Warehouses · Railway stations · Lanes · Leases and departures · Rate cards · Charges (pickup, delivery, packing, insurance, handling) · Taxes · Prohibited items · Cancellation and refund policy · Notification templates.

## 9. Pricing

- **Chargeable weight** = the greater of actual weight and volumetric weight (L × B × H ÷ divisor; the divisor is configurable).
- **Freight** from a rate card by lane (or zone pair) and weight slab, with a minimum charge.
- **Plus**: pickup charge (by zone), door delivery charge, packing, insurance (percentage of declared value, optional), handling.
- **Plus GST** on the taxable amount, invoiced with Railivo's GSTIN. A CA confirms rates and rules.
- **Business clients** can have their own rate cards or discounts. **White-label tenants** have their own rate cards with a markup on Railivo's cost.
- All amounts are stored in **paise** (whole numbers) to avoid rounding errors.
- Every quote is saved with the exact rate card version used, so prices can be explained later.

## 10. Technical structure

One repository (monorepo). TypeScript everywhere.

```
railivo/
├─ apps/
│  ├─ api/        NestJS backend: all business rules and the only thing that touches the database
│  │              (database schema and migrations in apps/api/prisma)
│  ├─ web/        Next.js: public website, customer and business portal, admin and ops panel
│  ├─ mobile/     Expo (React Native): Railivo customer app, Android + iOS        (from M6)
│  └─ partner/    Expo (React Native): Railivo Partner app (driver, warehouse, agent, leaseholder) (from M3)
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
| 1 | **Masters and serviceability** | Load pincodes, warehouses, stations, leaseholders, leases, rate cards; check if any two pincodes are serviceable |
| 2 | **Quote and booking (web)** | Get a quote, book and pay (test mode) from the website; receive confirmation and label |
| 3 | **First mile + Partner app** | Assign a driver; driver picks up with OTP in the Partner app; self-drop by QR; warehouse receives, re-weighs, LR generated |
| 4 | **Rail movement** | Create loads, assign to leases with capacity checks; agents and leaseholders confirm loading, transit, unloading |
| 5 | **Last mile + exceptions** | Door delivery or self-collect with proof of delivery; cancellations, refunds, holds, claims, returns |
| 6 | **Customer mobile app** | Do everything from the Railivo app that the website does |
| 7 | **Launch readiness** | Invoices and GST reports, notifications polished, security review, load testing, production go-live |
| 8 | **Business clients** | Company accounts with team logins, credit limits, bulk upload, monthly invoicing, booking API |
| 9 | **Settlements** | Agent, driver and leaseholder earnings, payouts and statements; business dashboards |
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

1. **Destination side:** Do you offer door delivery at destination as well as self-collect? Everywhere, or only in some cities?
2. **Warehouses:** Roughly how many today, and in which cities? Are they Railivo's own, or run by agents?
3. **Drivers:** Your own staff, agents' people, or a delivery partner (e.g. Porter, Shadowfax)?
4. **LR timing:** Is the LR issued at booking, or after weighing at the warehouse (as in this plan)?
5. **Leaseholder data:** How do you get lease and capacity details today: spreadsheets, calls, WhatsApp? Could leaseholders update capacity themselves in the Partner app?
6. **Pricing today:** Do you have an existing rate chart we can load as the first rate card?
7. **Payment for business clients:** Prepaid wallet, credit with monthly billing, or both?
8. **Languages:** English and Hindi at launch? Others?
9. **Brand:** Do you have a logo, colours, and the domain railivo.com for the website?
