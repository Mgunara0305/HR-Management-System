# Attendance Administration Guide

## Data model

- `raw_clock_events` — append-only facts (in / out / break start / break end)
  with a source (`manual`, `self`, `supervisor`, `import`, `device`, `api`,
  `mobile`). Never edited, never deleted.
- `attendance_records` — one authoritative row per employee per work date,
  derived from raw events plus the published roster.
- `attendance_corrections` — requested changes preserving both the original
  and the requested values.

## Derivation

`app.derive_attendance(employee, date)` runs after every clock event and
import. It resolves the rostered shift, builds the schedule **in the
company's timezone**, pairs clock events, computes worked / break / late /
early / overtime minutes, then sets a status in this order of precedence:

`on_leave` → `suspended` → `public_holiday` → `rest_day` → `absent` →
`missing_clock_in` → `missing_clock_out` → `late` → `present`

Records that are finalised or already corrected are never overwritten.
Missing punches always become exceptions — the system never invents a time.

## Daily routine

1. Open **Attendance administration** and pick the date.
2. Review the register; exception badges highlight late, missing punches and
   pending corrections.
3. Add missing punches with **Manual clock entry**, or load a file with
   **Import attendance**.
4. Run **Detect absences** for a past day. It creates absence records for
   rostered employees with no clock events and no approved leave, and
   notifies each of them to explain.
5. Work the **Absence review** queue as explanations arrive.
6. **Finalise day** once settled; finalised records stop re-deriving.

## Absence outcomes

`authorised`, `unauthorised`, `leave_converted`, `attendance_corrected`,
`unresolved`.

Two flags are HR-only decisions with **no automatic effect**:
`payroll_impact` (Phase 4 payroll may consider it) and `disciplinary_flag`
(Phase 6 may act on it). Nothing in the system deducts pay or opens a case
by itself — a human decides, and the decision is audited.

## Corrections

Employees or managers request; a **different** person approves (self-approval
is refused in SQL). Approval updates the derived record inside one
transaction, sets `correction_status = corrected`, and writes an audit entry
with the before and after values. Raw events stay untouched so the original
evidence always survives.

## Who sees what

Employees see only their own attendance; managers see their reporting chain;
`attendance.read` grants company-wide visibility; `attendance.admin` adds
manual entry, detection, correction approval and finalisation. IT
administrators have none of these by default.
