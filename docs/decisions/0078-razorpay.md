# 0078: Paying online with Razorpay

Date: 2026-12-04. Status: accepted (owner has a Razorpay account in Naad Logistics' name).

## Context

Companies paid into their Railivo wallet (decision 0073) offline, and the platform recorded each payment by hand.

## Decision

- **Settings → Plan → "Add money online"** (Settings: Edit) lets a company pay by UPI, card or net banking in **Razorpay's own payment window**. Railivo never sees card or bank details.
- **The server makes the order** for the amount, between ₹100 and ₹10,00,000 at once, through Razorpay's Orders API, with the platform's key. Only the public key id reaches the browser; the secret stays on the server.
- **The wallet is credited only after Razorpay's signature checks out** (HMAC-SHA256, as Razorpay documents), in one of two ways:
  - when the payment window finishes;
  - when **Razorpay's webhook** (`payment.captured`) reaches the server, signed with the webhook secret. This covers a payer who closes the window early.

  Whichever comes first credits the wallet; the other changes nothing.
- **What crediting records:** a top-up entry ("Paid online (Razorpay)", with the payment id as reference), audited.
- **Off until set up:** nothing about online payment shows, and the API refuses, until both keys are on the server.

## Setting it up (owner)

1. In the Razorpay dashboard, use **Test mode** first: generate a key id and secret.
2. Put them on the API server as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (see `apps/api/.env.example`). They are secrets: never in git or chat.
3. Add a webhook for `https://<API address>/public/razorpay/webhook`, event `payment.captured`, with a secret you choose. Put that secret on the server as `RAZORPAY_WEBHOOK_SECRET`.
4. Pay a small amount in test mode, then switch to live keys.

## Not in this change

- Customers paying bilties online, or topping up their wallet with a company (decision 0067). That would need each company's own Razorpay account, not the platform's.
- Refunds through Razorpay.
