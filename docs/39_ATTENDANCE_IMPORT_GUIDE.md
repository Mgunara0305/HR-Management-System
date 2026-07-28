# Attendance Import Guide

## Who can import

`attendance.import` in the company being imported into. HR manager, group HR
and HR officer roles hold it by default.

## File format

CSV with a header row:

```
employee_number,date,clock_in,clock_out
ACA-0006,2026-07-20,08:28,17:03
ACA-0007,20/07/2026,08:45,
```

- `date` accepts `YYYY-MM-DD` or `DD/MM/YYYY`.
- Times are `HH:MM` **in the company's timezone** and are converted to UTC
  on the way in.
- `clock_out` may be blank — the day then derives as `missing_clock_out`
  rather than an invented time.
- Limits: 2 MB, 1000 rows.

Download the template from **Attendance administration → Import attendance
→ Download template**.

## Validation before any write

The whole file is validated first: header shape, date parsing, time format,
and every `employee_number` resolved against active employees of the company
you are importing into (RLS-scoped, so numbers from another company simply do
not resolve). **If any row is invalid, nothing is imported** — the response
names the first failures with their row numbers. Fix the file and re-run.

## What import does

For each valid row it records raw clock events with `source = 'import'`
through the same `record_clock_event` path the UI uses, then re-derives the
attendance record for that employee-day.

## Re-running a file

Safe. Exact duplicate events collapse on a unique index
(`employee_id, event_time, kind`), so re-importing a corrected file does not
create duplicates or double-count worked time.

## Audit trail

Every import creates an `attendance_import_jobs` row with totals and status,
one `attendance_import_rows` row per source line (valid / invalid / imported
plus its errors), and an `attendance.imported` audit entry. If the import
stops partway, the job is marked `failed` with the failing row number and the
response reports how many rows were imported — re-running then skips what
already landed.

## Other sources

`raw_clock_events.source` also accepts `device`, `api`, and `mobile` for
biometric, access-control and mobile feeds. Those adapters write through the
same function and derivation path; only the transport differs.
