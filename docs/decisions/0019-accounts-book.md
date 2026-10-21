# 0019: Accounts book

Date: 2026-10-22. Status: accepted.

## Context

Naad keeps its accounts in OnlineLR today and sends them to a CA who uses Tally (docs/PLAN.md 5.11, 3I-3). Railivo already records money in its own tables: bilty totals, collections, remittances, loading payments, bills and credit notes. The accounts book must agree with those, be trustworthy for a CA, and work the same for every company using Railivo.

## Decision

- **Double entry.** A `Ledger` belongs to a group (cash, bank, customers, suppliers, direct/indirect income and expenses, duties and taxes, current assets and liabilities, capital, suspense). A `Voucher` has lines, each a debit or a credit, and debits always equal credits. A balance is debit minus credit: positive is Dr, negative Cr.
- **Ledgers:**
  - Every company starts with Railivo's own ledgers. These carry a `systemKey` and a fixed group: cash, freight income, output GST, TDS receivable, round off, agent service charges, loading charges, walk-in customers, capital, suspense.
  - It also gets editable expense and income heads.
  - Customers, agents and leaseholders get a ledger linked to their record the first time they appear on a voucher (`ledgerFor`). The voucher form offers them as `party:<id>`, so nobody sets up hundreds of ledgers by hand.
- **Vouchers:**
  - Numbered per company, financial year and type (`NL/RCV/26-27/0001`).
  - Never deleted or edited. A mistake is corrected by a reversal: an opposite voucher with a reason, linked both ways.
  - Each manual type has rules, kept in shared `voucherProblem`: a receipt debits cash or bank; a payment credits it; an expense debits an expense head; income credits an income head; a contra only moves between cash and bank; a journal is free.
- **One way in.** `AccountsService.post` writes every voucher, manual or automatic. In 3I-3b, operations call it inside their own transaction with `source = AUTO` and the source record. Those vouchers are reversed when the source is cancelled, never by hand.
- **Kept in step, not posted once** (3I-3b). `PostingsService.sync` works out the voucher a record should have now and compares it with the one it has. If it is unchanged, nothing happens; if it changed, the voucher is reversed and posted again; if the record was cancelled, the voucher is reversed. Every operation calls it in its own transaction, so the books and the record can't disagree. `syncAll` runs the same step for past records, so it never posts twice.
- **Money ledgers for payments:** cash mode goes to Cash; UPI, transfers and cheques go to the system "Bank account" ledger, which a company renames to its real bank (or moves with a contra).
- **Balances are computed** from voucher lines plus the ledger's opening balance; nothing is stored that could drift. The trial balance shows any mismatch between opening balances, as Tally does.
- **Permissions:**
  - The new area is *Accounts book*: View sees the books, Edit adds vouchers and ledgers, Full reverses vouchers and changes ledgers (opening balances included).
  - The built-in Accounts role gets Full; Ops gets none.

## Consequences

- The books agree with operations by construction once 3I-3b posts automatically. Until then, the accounts book holds manual entries only.
- Tally export (3I-3c) maps ledger groups to Tally's groups, with each ledger's `tallyName` as an override.
