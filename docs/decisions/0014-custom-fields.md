# 0014: Custom fields, conditions and formulas

Date: 2026-10-20 · Status: accepted

## Decision

- **Definitions are data.** A `CustomField` row belongs to a tenant and one record type: bilty, customer, load, agent, station or leaseholder. Each row has a key, label, type, choices, default, help text, required flag, conditions, a formula, where the field appears, an order and an on/off switch. The key cannot change after saving, because values are stored under it. A key cannot clash with a built-in name.
- **Values live on the record** in a `customFields` JSON column (default `{}`). This means no extra tables or joins, and values travel with the record into prints and reports. Money is stored in paise and weight in grams, like every other column. Formula results are stored as calculated, and money formulas are in rupees.
- **The API is the authority.** `CustomFieldsService.apply` runs whenever a record is created or edited, inside the same transaction. It:
  - normalises each value by its type;
  - drops fields that are hidden by their condition;
  - enforces required and required-when;
  - recalculates formulas in field order.
  Problems come back as `customFields.<key>` field errors, which the forms already display. Forms preview conditions and formulas live with the same shared code.
- **Formulas and conditions share one safe calculator** (`packages/shared/src/formula.ts`). It is a small tokenizer and parser that supports:
  - numbers, quoted text and field names;
  - `+ − × ÷ %`, comparisons, and / or / not;
  - min, max, round, ceil, floor, abs and if.

  It never uses `eval`, and errors are plain sentences. Formulas see built-in record fields in rupees and kg, so they read naturally (for example `declared_value * 0.002`). A formula is checked against the known names when it is saved.
- **Who can change them.** Every office user can read the definitions, because forms need them. Changing a definition needs settings:EDIT, and every change is audited. Switching a field off hides it everywhere but keeps its stored values.
- **Where fields appear:** forms and detail pages for every record type. Bilty fields can also appear on the printed bilty and as columns in the bilty register (and its Excel/CSV export).

## Follow-ups

- Formula charges that feed the bilty totals (3F-2), because totals stay with `calculateBiltyTotals`.
- Fields on deliveries, read-only fields, list columns, filters and other reports (3F-4 builders).
- Task-rule triggers that use custom fields (3F-3).
