# 0050: Office requirements link to the customer

Date: 2026-11-15. Status: accepted.

## Context

Requirements typed in by the office (counter, phone, WhatsApp) had only a name and mobile. Portal requests were linked to the customer (decision 0039), but a regular customer who phoned in was not, so their page didn't show the request and their saved pickup places (decision 0045) couldn't be used.

## Decision

- The requirement form's customer name suggests saved customers from the address book. Picking one links the requirement (`partyId`) and fills the mobile and email; **unlink** removes it.
- With pickup on, the linked customer's saved places appear as buttons that fill the pickup address and pincode.
- The API checks the customer belongs to the tenant. An edit that leaves out `partyId` keeps the link; an empty one removes it.
- A linked requirement appears on the customer's page ("Their requests") and in their portal, whoever entered it.
- Staff without access to customers still take requirements down by hand; the suggestions are just empty.
