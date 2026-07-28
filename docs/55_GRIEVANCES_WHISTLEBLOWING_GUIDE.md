# Grievances and Whistleblowing Guide

## Two different things

A **grievance** is a named employee raising something about their own
treatment at work. They want it resolved, and they expect to be kept informed.

A **whistleblowing report** is someone raising a serious concern about
wrongdoing — often not about themselves, often about someone more senior. The
person raising it may reasonably fear the consequences. That fear is the
design constraint.

## Grievances

Raised by the employee themselves, categorised, and handled by someone who is
neither the person who raised it nor the person it is about — both refused by
the database.

Stages run `informal → formal → appeal → closed`. Meetings record whether the
employee was offered a companion, because that is usually the disputed point
later. Actions carry an owner and a due date so a resolution is more than a
letter.

**Who can see a grievance:** the person who raised it, the handler, and
holders of `grievances.handle` / `grievances.manage` / `grievances.read`.

**The person the grievance is about has no access at all.** Not a redacted
view — no access. Someone who knows their manager can read a complaint about
them will not make one, and a grievance procedure that nobody uses is worse
than none, because it looks like evidence that nothing is wrong.

## Whistleblowing: anonymity that is real

An anonymous report stores **no link to the reporter whatsoever** — no
employee id, no contact, no `created_by`. There is nothing in the row for an
administrator, a database export, or a court order to resolve back to a
person. `app.guard_report_anonymity` refuses an anonymous report that carries
reporter details, and refuses to de-anonymise one afterwards.

The reporter receives a **reference and a one-time access code**. Only a
bcrypt hash of the code is stored, so:

- reading the table does not yield a working code;
- possession of the code is the only way to reach the report;
- nobody, including the handler, can work out who holds it.

`open_anonymous_report(reference, code)` returns the status, the outcome and
the messages exchanged with the reporter — never the internal notes. A wrong
code and an unknown reference return the same message, so the function cannot
be used to discover which references exist.

The cost of this design is real and worth stating: the reporter cannot log in
and see their own report, because the system genuinely does not know it is
theirs. Losing the code means losing the thread. That is the price of the
guarantee, and the interface says so plainly at the point the code is shown.

### Named reports

A reporter may identify themselves instead, in which case the usual fields are
populated and they can be contacted directly. The choice is theirs, and the
form makes both routes equally prominent.

### Retaliation

`retaliation_check_due`, `retaliation_reported` and `retaliation_note` exist
because retaliation is the main risk a speak-up scheme carries. Schedule the
check when the report is triaged, and do it.

## Who receives whistleblowing reports

Only `whistleblowing.handle`, which by default is **group HR, not company HR**.
A concern about a company's own management should not land on the desk of the
people it concerns.

## Anonymous access without an account

`submit_anonymous_report` and `open_anonymous_report` are granted to `anon`
deliberately, so a concern can be raised by someone who has no account, or who
does not want to sign in to raise it. Everything else in this module requires
authentication.
