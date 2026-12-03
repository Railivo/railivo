# 0073: Company wallets and the monthly charge

Date: 2026-12-03. Status: accepted (owner asked for wallets for the companies that use Railivo, with the plans of decision 0072).

## Context

Companies on a plan (decision 0072) must pay for it. The owner wants them to keep money with the platform, as agents and customers do with a company (decision 0067).

## Decision

- **Each company has a wallet with the platform:** a balance, the credit the platform allows (how far below zero before it shows as "Payment due"), and every entry.
  - The platform records money paid in, money given back (never below zero) and corrections (a charge or a credit, with a reason).
  - Any entry can be cancelled with a reason. Cancelling a monthly charge is how it is waived.
  - All of it is audited on the platform.
- **The monthly charge:** early on the 1st, each company is charged for the month before. The charge is two entries: the plan fee, and each bilty beyond those included at the plan's price.
  - **Who is charged:** a company that is active, was on a plan, existed during the month, and wasn't on trial in it.
  - **Once only:** a month is charged once per company, enforced by the database, whatever runs it. The platform can also run it from Platform → Companies, and repeating it does nothing.
  - **Trials:** a trial that has ended turns active by itself and is charged from the month after.
- **Suspended or closed companies can't book new bilties.** They can still sign in, see their work and pay. Suspending stays the platform's decision; it is not automatic.
- **Where it shows:**
  - Platform → Companies shows each wallet's balance and "payment due", with a page per company.
  - Each company sees its wallet on Settings → Plan.

## Not in this change

- **GST on the subscription.** Railivo's fee is a taxable service, so it needs GST tax invoices. Charges are taken before GST until the CA confirms the rate and invoice format.
- **Posting these to the platform's own accounts book.** It waits for the GST treatment.
- **Online payment** of the wallet by the company.
