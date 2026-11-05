# 0023: Form layouts

Date: 2026-10-25. Status: accepted.

## Context

The plan asks companies to "show, hide, rename and reorder fields on forms" (docs/PLAN.md 9d, 3F-4). The bilty form is where an office spends its day. Offices differ:
- one never uses e-way bills;
- another must always have the customer's invoice number;
- a third books mostly Paid, door-delivery parcels.

Custom fields (3F-1) already cover a company's own fields. This is about Railivo's standard fields.

## Decision

- **The bilty form first.** `CompanyProfile.formLayouts` keeps a layout per form; only the bilty form has one now. Other forms get theirs when a company needs them, through the same column and `resolveFormLayouts`.
- **What can change:**
  - **Section order and names.** The sections are rendered in the company's order in the page itself (not reordered by CSS), so keyboard and screen-reader order follow what is seen.
  - **Optional fields:** hidden, renamed or required. The list is fixed in `BILTY_FORM_FIELDS`, each with the input path problems are reported on.
  - **The starting mode, payment, delivery and risk** for new bilties. Edits and copies keep their own values.
- **Required means the API checks it.** `BiltiesService.prepare` runs shared `biltyFormIssues` on every create and edit. It returns the same `issues` shape as validation, so the form shows the message on the field. A rule set in Settings holds however a bilty is saved, not only in this form. Goods lines count for packing and contents.
- **Protected:** route, parties' names, packages, weight and rate are not in the list, so they can't be hidden or made optional. An advance can be hidden but not made compulsory. A field can't be both hidden and required.
- **Hiding never loses data.** A hidden field's value stays in the form's state and is saved as it was, so editing an old bilty after hiding a field doesn't clear it.
- Stored layouts that no longer validate fall back to the standard form. Changes are audited. "Back to standard form" stores an empty layout.

## Consequences

- Making a field required affects edits of older bilties too. Someone editing one must fill it in. This is intended: the rule describes what a complete bilty is for this company.
- New optional fields added to the bilty later need an entry in `BILTY_FORM_FIELDS`, and a wrapper in the form, to become customisable.
