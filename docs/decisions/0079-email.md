# 0079: Email through Zoho ZeptoMail

Date: 2026-12-04. Status: accepted (owner asked for a provider that is cheap and good; the account is theirs to buy).

## Context

The platform approved company sign-ups (decision 0074), but someone had to send the first sign-in by hand.

## Decision

- **Provider: Zoho ZeptoMail.** It is built only for transactional email (sign-ins, invoices, alerts). It is pay-as-you-go: credits of 10,000 emails cost about ₹200–₹250 and last 6 months, with no monthly fee. It has an India data centre (`api.zeptomail.in`) and good delivery.
  - Alternative: Amazon SES (about $0.10 per 1,000) is cheaper at very large volume. It needs an AWS account, leaving its sandbox, and more setup. Railivo can switch later: there is one driver per provider.
- **Off until set up.** `EMAIL_DRIVER`:
  - `none` (default) sends nothing;
  - `log` prints only who it is for and the subject, never the body, since emails may carry a temporary password;
  - `zeptomail` sends.
- **Sending never blocks the work.** If email fails or isn't set up, the action still goes through and the screen says so.
- **First uses:**
  - Approving a sign-up emails the company code, email and temporary password, with the sign-in link when `PUBLIC_WEB_URL` is set. The platform screen says whether it was emailed. The password is still shown once, in case the email doesn't arrive.
  - Rejecting a sign-up emails the reason.

## Setting it up (owner)

1. Sign up at ZeptoMail (zeptomail.zoho.in) and buy credits.
2. Add and verify the sending domain (e.g. `railivo.com`): add the DNS records ZeptoMail shows (SPF, DKIM).
3. Create a Mail Agent and copy its **Send Mail token**.
4. On the API server, set:
   - `EMAIL_DRIVER=zeptomail`;
   - `ZEPTOMAIL_TOKEN=<the token>`, a secret: never in git or chat;
   - `EMAIL_FROM=noreply@railivo.com`;
   - optionally `EMAIL_FROM_NAME`.

## Later

- Subscription invoices by email.
- Low-wallet and trial-ending reminders to companies.
- Password reset.
