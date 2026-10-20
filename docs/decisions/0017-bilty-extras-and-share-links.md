# 0017: Bilty extras and private share links

Date: 2026-10-21 · Status: accepted

## Context

Naad's office uses OnlineLR every day. To replace it, the bilty needs goods lines with HSN codes, round-off, TDS, freight hidden on some copies, copying an earlier bilty, and demurrage. At dispatch the office sends the load photo and the LRs to the destination agent on WhatsApp (plan section 5.11).

## Decision

- **Goods lines** are their own table (`BiltyGoodsLine`). The bilty's packages and weights stay the totals that freight and reports use. If every line has a package count, the lines must add up to the bilty's packages. This is checked in the shared schema, so the form and the API agree.
- **Round-off** is a company setting, applied inside `calculateBiltyTotals` and stored per bilty as `roundOffPaise`. GST is never rounded separately. Half a rupee or more rounds up. An issued bilty keeps its stored numbers when the setting changes.
- **Hidden amounts** come from either a company list of copy names (`hideAmountsOnCopies`) or a per-bilty flag. The print shows "As agreed" and leaves out the payment QR. Amounts are still stored and reported.
- **TDS** is recorded on office payments (`Collection.tdsPaise`). It settles the bilty along with the money received: `collectedPaise` grows by amount plus TDS. Cancelling the payment reverses both. Agents never record TDS. The TDS register comes with the accounts book (3I-3).
- **Demurrage** is a calculator (`calculateDemurrage`) that adds an ordinary charge line. Nothing new is stored, so the totals rules are unchanged.
- **Financial-year lists.** Bilties and loads already store their FY. Lists open on the current year, with earlier years and "all" available.
- **Share links** (`ShareLink`):
  - A random 24-byte token is stored only as a SHA-256 hash.
  - Links expire after 7, 30 or 90 days and can be withdrawn. Views are counted.
  - A link opens `/s/<token>` without a login and shows the printable bilty, or for a load the manifest and every bilty. The page uses the same `BiltyCopy` component as the print page.
  - Shared bilties carry only printed data: no warnings, no hub details, and only custom fields marked for print.
  - Every failure (unknown, expired, withdrawn, cancelled) gives the same answer, and the public route is rate-limited.
  - Search engines are told not to index these pages.
- **Sending** is by WhatsApp click-to-chat (`wa.me` with the message and link), email or copy. No messages are sent automatically yet; that comes with M4 notifications. On a load, **Send to agent** prefills the destination and origin agents. Load photos join the shared page with 3H.

## Follow-ups

- Send links automatically on WhatsApp once the provider is set up (M4).
- Add photos to shared loads and bilties (3H).
