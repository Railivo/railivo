# 0053: The customer hears when a claim is closed

Date: 2026-11-15. Status: accepted.

## Context

A customer who raised a claim (decision 0051) only learnt the outcome by opening their portal or calling the office.

## Decision

- When a claim is **settled** or **rejected**, the customer gets a message through the outbox (`queuePartner`, recipient CUSTOMER), in the company's message language.
  - **Settled:** the amount and how it was settled.
  - **Rejected:** the reason. The customer already sees that reason in their portal.
  - Both end with the office phone number.
- **Conditions:** messages must be on, and the claim's customer record must have a mobile. Being looked into sends nothing, and the office's working note is never included.
- The message is queued in the same transaction as the close, so a refused close sends nothing. One message per claim and outcome (`claim:<id>:<status>`).
