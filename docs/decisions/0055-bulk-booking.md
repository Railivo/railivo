# 0055: Bulk booking from the customer portal

Date: 2026-11-15. Status: accepted.

## Context

Business customers send many shipments at once. Booking each in the portal form is slow, and Delhivery One offers bulk upload. The plan lists bulk upload under milestone 9; a first version fits now because each row is an ordinary portal request.

## Decision

- **Portal → Book → Book many at once.** The customer downloads a CSV template, fills one row per shipment (Excel or Google Sheets), and chooses the file. Up to 100 rows per file and 1 MB.
- **Columns:** from and to station codes, packages, weight in kg, goods and receiver are required. Receiver mobile, pickup (yes/no, with address and pincode), wanted-by date, declared value in rupees and notes are optional.
- **Checking:** the file is read in the browser by `parseBulkBooking` (`packages/shared/src/bulk-booking.ts`).
  - Station codes are matched to the company's active stations. Weights go through `kgToGrams` and rupees through `rupeesToPaise`.
  - Each row is checked with the same `portalBookingSchema` as a single booking.
  - The preview shows each line as ready, or with what to fix. Rows that need fixing are left out.
  - The customer confirms once that none of the goods are prohibited.
- **Sending:** the good rows go to `POST /portal/requests/bulk`. The API checks them again with the same schema, then refuses the whole file if any station isn't one of the company's active stations, before making anything. Each row then becomes its own portal request (decision 0039), so the office sees, assigns and books them like any other. Throttled to 3 files a minute.

## Consequences

- A file is not all-or-nothing after the station check: rows are made one by one, as separate requests.
- Bulk bilties for the office, and bookings by API for business clients, remain milestone 9.
