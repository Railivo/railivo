# 0046: Bills in the customer portal

Date: 2026-11-13. Status: accepted.

## Context

Credit (TBB) customers are billed periodically (docs/PLAN.md 5.11). They asked the office for copies of bills and for what was still due. The customer portal (decision 0038) showed the amount owed but not the bills behind it.

## Decision

- **Portal → Bills** (`GET /portal/bills`): the customer's own bills, newest first. Each shows its number, date, how many bilties, due date, the amount billed, and Paid / Due / Overdue with the balance. Cancelled bills aren't shown.
- **One bill** (`GET /portal/bills/:id`) shows exactly what the office prints. The bill's body moved into a shared `InvoiceDoc` component used by the office print page and the portal, so the two can never differ.
  - It includes the company's bank details and the UPI QR for the balance.
  - **Print / Save PDF** uses the browser's print dialog.
  - Another customer's bill, or a cancelled one, is "not found".
- It is built on the office's own bills service, so totals, payments and credit/debit notes are the same numbers the office sees.

## Consequences

- Paying a bill online from the portal comes with a payment gateway. Until then, the UPI QR on the bill is the quickest way to pay.
- Receipts for payments can join the same page later.
