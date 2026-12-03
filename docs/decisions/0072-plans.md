# 0072: Plans for the companies that use Railivo

Date: 2026-12-03. Status: accepted (owner chose the suggested plans and asked for company wallets with them).

## Context

Railivo is sold to other logistics companies on subscription (docs/PLAN.md milestone 10). Nothing said which plan a company was on, what it could use, or who decides.

## Decision

- **The platform** is the company that runs Railivo (Naad Logistics). Its super admins, and nobody else, see a **Platform** section with:
  - **Companies:** every company's plan, status and use;
  - **Plans:** what companies pay and get.

  A database flag marks the platform company. The seed sets it, and the migration sets it on the first company of an existing install. Every platform request checks the flag and the super admin role again in the API.
- **Plans** are set by the platform, not per company: code, name, monthly fee, bilties included, price of each extra bilty, most branches, most logins (empty = no limit), and included features. Railivo starts with three, which are only suggested prices for the platform to change:

  | Plan | Fee a month | Bilties included | Each extra | Branches | Logins | Includes |
  |---|---|---|---|---|---|---|
  | Starter | ₹2,999 | 300 | ₹5 | 1 | 5 | the basics |
  | Business | ₹7,999 | 1,500 | ₹4 | no limit | no limit | portal, accounts, messages, customisation |
  | Enterprise | ₹19,999 | 5,000 | ₹3 | no limit | no limit | everything, own brand, booking API |

- **Each company** has a plan and a status: on trial (with an end date), active, suspended or closed. Changes are audited on the platform.
  - The platform company itself has no plan and can't be suspended.
  - A company with no plan has no limits, so nothing changes for an install until the platform puts its companies on plans.
- **Limits apply at once:** adding a login (office or agent; customer and leaseholder logins don't count) or a branch beyond the plan is refused, with a message to ask for a bigger plan.
- **Each company sees Settings → Plan:** its plan, what it includes, its status and this month's use, with what the month will cost so far.

## Next

- Company wallets and the monthly charge: fee plus extra bilties, from the wallet (decision 0073).
- Suspended companies can't book.
- Features switched off per plan in the screens.
- Sign-up with a trial, approved by the platform.
