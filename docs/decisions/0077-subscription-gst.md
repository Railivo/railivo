# 0077: GST and tax invoices on subscription charges

Date: 2026-12-04. Status: accepted (owner: GST at 18%).

## Context

Railivo's monthly charges to companies (decision 0073) were taken before GST, waiting for the rate. The owner set it at 18%.

## Decision

- **A tax invoice per company and month.** When a month is charged, the platform issues one tax invoice:
  - the plan fee and any extra bilties as lines, each with SAC **998314**;
  - **GST at 18%** on their total;
  - a number from its own series, e.g. `NL/SUB/26-27/0001`.

  The company's wallet is charged the invoice total, as three linked entries: fee, extra bilties and GST.
- **Who and where:**
  - The supplier is the platform company, with its first branch that has a GSTIN (name, address, state, GSTIN). The recipient is the company, with its first branch that has one.
  - The place of supply comes from the recipient's GSTIN, or else its branch's state: another state means **IGST 18%**, the same state **CGST 9% + SGST 9%** (UTGST in union territories). The same `calculateGst` as bilties works it out.
  - The supplier and recipient are copied onto the invoice on the day it is made, so later changes don't alter it.
- **Printable:** the invoice prints on A4 for the platform and for the company (Settings → Plan → Tax invoices).
- **Waiving or correcting a month** means cancelling its invoice, with a reason. All its charges come off the wallet together, and it stays on record as cancelled. The month can then be charged again, under a new number. A single charge entry can't be cancelled on its own.
- **Prices:** plan prices are before GST. The sign-up page says "+ 18% GST", and the company's monthly estimate says "plus 18% GST".

## To confirm with the CA

- The SAC (998314 is used for now).
- Whether cancelling an invoice needs a credit note instead, once real invoices are issued.
