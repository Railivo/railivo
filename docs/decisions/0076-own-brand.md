# 0076: A company's own brand and web address

Date: 2026-12-03. Status: accepted.

## Context

The Enterprise plan includes "own brand and domain" (decision 0072). Every company saw Railivo's name and logo everywhere, and the public pages (sign-in, tracking, booking) belonged to the one company the site was set up for.

## Decision

- **Own web address.** The platform sets a company's own web address (Platform → Companies), e.g. `parcel.shahcargo.in`. An address belongs to one company. Changes are audited.
- **On that address, the company's own:**
  - **sign-in:** its staff, agents and customers sign in to it without typing a company code, and the "use Railivo" link and company-code box are hidden;
  - **tracking and complaints;**
  - **booking.**

  The web app asks the API which company the address belongs to (`GET /public/site?host=`). Any other address works as before.
- **Own brand.** When the company's plan includes own brand, its name (brand name, or legal name) and logo from Settings → Company replace Railivo's:
  - in the admin area, agent area, customer portal and leaseholder area, from the signed-in user;
  - on its public pages, from the address.

  Without own brand in the plan, the address still works, with Railivo's brand.
- **Logo links:** the logo stays private, shown through a link that lasts an hour (decision 0018).

## For the owner, to set up each address

The company points its address at Railivo's web server (a DNS record its domain provider sets), and the server is given a security certificate (https) for it. Both are hosting steps outside Railivo; once done, entering the address here is all that is needed.

## Not in this change

- Each company's own colours.
- Branded mobile app builds (milestone 10).
- The sender name on WhatsApp/SMS, which belongs to the message provider set-up (4c).
