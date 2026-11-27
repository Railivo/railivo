# 0063: Raise a complaint from the tracking page

Date: 2026-11-27. Status: accepted.

## Context

A customer could raise a claim only from their portal (decision 0051), which needs a login that most senders and receivers don't have. The owner shared another company's tracking page that lets anyone tracking a parcel raise a complaint and see the ones already raised.

## Decision

- **Who can complain:** whoever can track the parcel, meaning someone with the bilty number and the sender's or receiver's mobile. It is the same check as tracking, with the same "not found" message for a wrong number or mobile, so complaints can't be used to find out which bilty numbers exist. At most 5 tries a minute.
- **What they give:** what happened (damaged, short or lost), a description, and optionally their name and the amount they claim.
- **What it makes:** an ordinary claim, raised by the customer, which the office handles as any other (decisions 0051 to 0053 and 0060). The office sees the name as "Ravi (tracking page)". The claim goes on the customer record of whoever complained (sender or receiver, by the mobile used), or else on the billed customer's. It is audited with no user, because none was logged in.
- **One open complaint per parcel.** A second gets the number of the open one.
- **What tracking shows:** each complaint's number, kind, status, a plain message about where it stands, and the outcome once closed. The description, the office's notes, staff names and the complainer's name are not shown.

## Not in this change

- Photos with a complaint from the tracking page. The customer can add them from the portal, or send them to the office.
- A message to the office when a complaint comes in. It shows on the Claims badge and in the open-claims task (decision 0051).
