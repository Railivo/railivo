# 0006: Bilty, GST and numbering

Date: 2026-10-18 · Status: accepted

## Decision

- **A bilty is a snapshot.** It stores the parties, branch GSTIN and state, rate, minimum charge, charges, GST split and totals it was issued with. Later changes to masters or settings never change an issued bilty.
- **Rail per-kg rates always come from the rate master.** The API ignores any per-kg rate sent by the browser for rail; ops choose "fixed amount" to charge something else, and the bilty records which basis was used. Road and air have no rate master yet, so ops enter the per-kg rate.
- **Numbering:** one counter per tenant + branch + mode + financial year (`BiltySequence`), incremented inside the bilty's transaction, so concurrent saves never share a number. The format is a tenant setting (default `{TENANT}/{BRANCH}/{MODE}/{FY}/{SEQ}` → `NL/RJT/RAIL/26-27/0001`). Formats without `{FY}`, `{BRANCH}` or `{MODE}` are allowed but warned about; if a number would repeat, saving fails with a clear message instead of creating a duplicate.
- **Branch, mode and financial year can't be changed after issue** (they decide the number). To change them, cancel and re-issue. Everything else can be edited while the bilty hasn't been loaded; each edit is audited with before and after values.
- **GST** (`packages/shared/src/gst.ts`), applied to freight + extra charges:
  - The billed party follows the payment type: Paid → consignor, To Pay → consignee, TBB → the chosen credit customer.
  - The place of supply is the billed party's GSTIN state. If they aren't registered, it's where the goods are handed over (the issuing branch), per IGST Act s.12(8).
  - Same state as the branch → CGST + SGST, or CGST + UTGST in union territories without a legislature. Different state → IGST.
  - Each half is rounded to the nearest paisa. GST rates are set per mode in settings.
  - **A CA must confirm the rates, whether extra charges are taxed together with freight, and the UT list before launch.**
- **GSTINs are checked** with the official check digit, so a single wrong character is caught.
- **TBB only for credit customers:** the billed party must be marked as a credit customer (with a billing cycle) in Parties.
- **E-way bill:** a warning, not a block, when the declared value is at or above the tenant's threshold (default ₹50,000) and no e-way bill number is entered. Exemptions exist, so blocking would stop legitimate bilties.
- **Parties** are saved to the address book from each bilty: matched by the one picked, else GSTIN, else mobile + name. Existing parties aren't overwritten from a bilty.
- **Printing** is an A4 HTML page (`/print/bilty/[id]`) with one page per copy from the tenant's copy list, printed or saved as PDF from the browser. It includes a UPI QR for the balance when the tenant has a UPI ID.
- **Settings defaults** are created on first use: rail enabled at 5%, road and air off, the nine standard charge types, four copies, the default number format.

## Follow-ups

- Logo upload for the bilty header (needs file storage).
- Server-generated PDF for sharing on WhatsApp and email (milestone 4).
- Road and air rate masters (city to city) once those charts exist.
- TBB invoicing on each customer's cycle (milestone 9).
