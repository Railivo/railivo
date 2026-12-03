# 0074: Companies sign up, the platform approves

Date: 2026-12-03. Status: accepted (owner chose the suggested sign-up: a form, the platform approves, a 14-day trial).

## Context

With plans and wallets (decisions 0072 and 0073), other logistics companies need a way in, and a way to sign in once they are on Railivo. The website signed everyone in to one company, set when the site is deployed.

## Decision

- **The sign-up page** (/signup, linked from the login page) shows the plans offered. Prices are shown "+ GST" until the GST treatment is settled.
  - A company enters its name, a **company code** (small letters, digits or -, e.g. shah-cargo), the contact's name, email and mobile, its city and a message.
  - Nothing is made yet. The request waits for the platform.
  - A code is refused if a company already uses it, or another request is waiting for it.
  - The page takes at most 3 sign-ups a minute.
- **Platform → Sign-ups** lists the waiting requests.
  - **Approving** makes the company, on its chosen plan, on trial for 14 days (it turns active by itself, decision 0073), with the contact as its first super admin.
  - Their temporary password is shown to the platform **once**, to send to them. They must choose their own when they first sign in.
  - **Rejecting** needs a reason, and frees the code.
  - Both are audited on the platform.
- **Signing in:** the login form has "Signing in to another company?" with a company code. Left empty, it signs in to the site's own company as before.

## Not in this change

- Emailing the sign-in details automatically (needs an email provider). The platform sends them for now.
- Each company's own brand and domain (Enterprise), and the new company's set-up checklist.
