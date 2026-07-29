# Engagement Guide — surveys, suggestions and recognition

## The two ways an anonymous survey leaks

**The obvious one**: storing who responded. `survey_responses` has no
employee column populated on an anonymous survey, and a trigger refuses one.
Who was *invited* and whether they responded lives in a separate table,
`survey_participation`, which never records what anyone said.

**The one that actually catches people**: filtering. If results can be split
by department and a department has three people, the filter identifies them.
If two responded and one is known, the other is deduced. So:

1. A survey declares which attributes it will report on
   (`report_by_department`, `report_by_grade`, `report_by_branch`,
   `report_by_tenure`). Anything not declared is **stripped from the
   response on insert** — it is never stored, so it cannot narrow a group
   later.
2. `survey_results` refuses to group by an attribute the survey did not
   collect, rather than returning a misleading empty split.
3. Any group below `minimum_responses_to_report` (default 5, never less than
   3) returns **no average and no response count**, with a note saying why.

That last point matters more than it looks. Reporting "3 responses,
withheld" in a team of four tells you exactly who did not answer. The count
is suppressed too.

Suppression happens inside the database function, not in whoever writes the
report — so an export, a dashboard and a printed summary all get the same
protection.

## Free text

A question flagged `may_identify_respondent` — typically free text — carries
a warning to whoever reads the results. People describe their own situation:
"since I came back from maternity leave" identifies someone in a team of
twenty regardless of what the schema stores. The system cannot prevent that,
so it says so.

## Suggestions

Named or anonymous, the same rule: an anonymous suggestion stores no
submitter, refused by trigger. A named one is visible to its author and to
engagement managers.

## Recognition

`recognition_types` decides whether a form of recognition carries a payment.
Where it does, awarding it requires approval — the database refuses
otherwise, because recognition with money attached is a payroll matter.

Nobody nominates themselves. Public recognition is visible across the
company by design; that is the point of it.

## Permissions

| Action | Permission |
|---|---|
| Respond to surveys, make suggestions | `engagement.respond` (every employee role) |
| Run surveys, review suggestions, give recognition | `engagement.manage` |
| View survey results | `engagement.results` |

Raw `survey_responses` rows are readable only by `engagement.manage` holders,
for administration. Everyone else — including anyone reporting on the
results — goes through `survey_results`, so the suppression cannot be
bypassed by querying the table directly.
