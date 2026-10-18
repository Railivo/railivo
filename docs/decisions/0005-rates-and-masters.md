# 0005: Rates and master data

Date: 2026-10-18 · Status: accepted

## Decision

- **One rate per origin station → destination station**, in paise per kg, with an optional minimum charge and cost per kg. No weight slabs: the owner's chart is a flat per-kg rate.
- **No versioned rate cards.** Rates are edited in place. Instead of versions, every change is written to the audit log with the old and new values, and each bilty (M2) will store a copy of the rate and charges it used. This keeps the admin screens simple while still explaining any past price.
- **Chart import** (`POST /rates/import`, with `/preview` first) creates missing stations and cities, adds new rates, updates changed ones and leaves identical ones alone. A chart without cost or minimum-charge columns keeps whatever an admin entered for those. Grouped codes ("HWH/SHM") get the same rate each.
- **Freight** = chargeable kg (actual weight rounded up to the next whole kg) × rate, raised to the minimum charge. Weights are integer grams. Shared code: `packages/shared/src/freight.ts`.
- **Permissions:** operations staff can add and edit stations, agents, leaseholders and leases, and can view rates; only admins can change or import rates (`RATE_EDITOR_ROLES`).
- **Bookable route** = active rate + active agent at both stations (`GET /rates/quote` lists what's missing).
- **Sessions in the admin panel** are renewed by `apps/web/src/proxy.ts` before pages and form actions run, so a long form never fails because the 15-minute access token expired.

## Why

The owner asked for station-wise rates editable in the admin panel and for bilties to pick the rate up from that master automatically. Recording changes in the audit log and snapshotting rates on each bilty gives the traceability that versioned rate cards would, without making the owner manage versions.

## Follow-ups

- Station names and cities come from the chart; some need correcting (e.g. Bandra's city should be Mumbai; HWH and SHM are both named "Kolkatta").
- Pincode → station mapping arrives with online booking (M2).
