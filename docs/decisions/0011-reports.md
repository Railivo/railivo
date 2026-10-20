# 0011: Reports and exports

Date: 2026-10-20 · Status: accepted

## Decision

- **One catalogue** of reports in `packages/shared/src/reports.ts`: key, group, title, filters and the permission needed. The web builds the Reports page and filter forms from it; the API checks the same permission.
- **The API runs every report** and returns columns (typed: money in paise, weight in grams, dates), rows and totals. The same result is shown on screen and written to Excel or CSV by the API, so a download always matches the screen. Money is converted to rupees and weight to kg only in files.
- **Reports read stored numbers.** Bilty totals, GST and collections come from what each bilty stored when issued (plan rule: never recalculate an issued bilty).
- **Scope:** every report filters by tenant and the user's branch limits. Money from agents isn't tied to a branch, so the day book shows it only without a branch filter or limit.
- **Permissions:** most reports need reports:View; money reports need deliveries:View, operations reports loads:View, the margin report reports:Full, the audit log and login history audit:Full. **Exporting needs reports:Full** and every export is written to the audit log.
- **Limits:** a report returns at most 5,000 rows (it says so when cut) and a period of at most three years.
- **Excel** files are made with `exceljs`: a title, the filters in words, frozen headers, rupee and kg formats and a totals row. CSV has a byte-order mark for Excel, and cells that could run as formulas are neutralised.
- **SAC codes** for the GST summary are a per-mode setting (Settings → Transport modes), left blank until the CA confirms them.

## Follow-ups

- Dashboard and office tasks (3E, second part).
- Agent payments are not yet a cost in the margin report (milestone 9).
