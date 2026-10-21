# 0021: Saved reports

Date: 2026-10-22. Status: accepted.

## Context

The plan asks for a report builder: choose columns, filters and grouping, and save them (docs/PLAN.md 9d, 3F-4). Railivo already has a catalogue of about thirty reports, each written and tested against the data, with permissions, branch limits and Excel/CSV export. A builder that wrote its own database queries would duplicate that work and could get money, GST or permissions wrong.

## Decision

- **A saved report is a catalogue report plus settings**, never a new query. `SavedReport` keeps the base report key, its filters and a layout. Running it runs the base report exactly as the catalogue does (same permission checks, branch limits and row limit), then shared `applyReportLayout` shapes the result.
- **The layout:**
  - columns chosen, renamed and ordered;
  - "only rows where": a condition in the safe calculator over the report's columns, money in rupees and weight in kg as elsewhere in the studio;
  - grouping by a text or date column (dates by day or month), giving a count and the sums of money, count and weight columns;
  - sorting.
  - Totals are worked out again from what is shown. A condition naming a column the report doesn't have is refused with a reason instead of quietly matching nothing.
- **Rolling periods.** The filters keep a period (today, yesterday, this or last month, this or last Indian financial year) or fixed dates. `periodRange` resolves the period each time it runs, so a saved "this month" stays useful. Dates typed on the saved report's page change only that view.
- **Who sees what:**
  - A saved report is visible only if its viewer can see the base report.
  - It is private to its owner unless shared. Sharing, and changing or removing someone else's shared report, needs `reports:FULL`.
  - Exporting needs `reports:FULL` and is audited, as for any report.
- **Same output everywhere.** The page and the Excel/CSV file use the same shaped result.

## Consequences

- New catalogue reports can be saved and customised without more work.
- The row condition and grouping work on at most the report's row limit (5,000 rows), since they apply after the base report runs. Narrowing the filters is the remedy, as for any report.
- Saved reports, unlike audit rows and files, can be removed; their creation, changes and removal are audited.
