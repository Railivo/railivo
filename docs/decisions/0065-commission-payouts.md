# 0065: Paying commissions, through the accounts book

Date: 2026-11-27. Status: accepted.

## Context

Commissions were earned on delivery (decision 0061) and agents could see them (decision 0064). But nothing recorded paying them, and they didn't reach the accounts. So the books didn't show what was owed to agents and staff.

## Decision

- **Each commission is posted when it is earned,** in the delivery's transaction.
  - The debit goes to a new **Commission** expense ledger.
  - The credit goes to whoever is owed: the agent's own ledger (the one that already holds their loading charges and To Pay), or, for staff, a new **Staff commission payable** ledger.
  - Past commissions are posted the next time the books are brought up to date (`syncAll`).
- **Money → Commissions to pay** lists, for each agent and staff member, the commissions not yet paid and their total.
  - Paying: tick the bilties and enter the date, how it was paid (cash, UPI, bank, cheque or other), a reference and a note. The payment is exactly what the ticked commissions add up to: each commission is paid in full or not at all, so nothing is part-paid.
  - It posts a payment voucher, debiting the payee's ledger and crediting cash or bank, and is audited.
  - Two people paying the same commission at once can't both succeed.
- **Cancelling a payment** (with a reason) makes its commissions unpaid again and reverses its voucher. The payment stays on record.
- **Who:** seeing needs Accounts: View, paying Accounts: Edit, cancelling Accounts: Full.
- **Agents' Earnings** (decision 0064) now show each commission as paid or not yet paid.

## Not in this change

- Paying part of a commission, or paying an amount not tied to bilties. Use an ordinary payment voucher for that.
- Taking a commission back when a delivered bilty is later returned or credited.
