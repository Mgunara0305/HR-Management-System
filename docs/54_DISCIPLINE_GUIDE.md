# Disciplinary Procedure Guide

> A disciplinary record can end someone's employment. The controls in this
> module are not paperwork — they are what makes the outcome defensible, and
> the database enforces them rather than trusting the interface.

## The process

```
case opened → allegations put to the employee → investigation
   → hearing (with notice, and the right to be accompanied)
   → decision and sanction → appeal (heard by someone else)
```

## The controls, and where they live

| Rule | Enforced by |
|---|---|
| Nobody investigates or chairs their own case | Trigger on `disciplinary_cases` |
| The investigator cannot also chair the hearing | Trigger on `disciplinary_cases` |
| A hearing cannot be held on an allegation the employee has not seen | Trigger on `disciplinary_hearings` |
| A hearing cannot be marked held without a recorded notice date | Trigger on `disciplinary_hearings` |
| Proceeding in the employee's absence needs a written justification | Trigger on `disciplinary_hearings` |
| A sanction requiring a hearing cannot be imposed without one | Trigger on `disciplinary_sanctions` |
| The investigator cannot decide the outcome | Trigger on `disciplinary_sanctions` |
| An appeal cannot be heard by the person whose decision is appealed | Trigger on `disciplinary_appeals`, and again in `decide_disciplinary_appeal` |
| Held hearings' minutes cannot be rewritten | Trigger on `disciplinary_hearings` |
| A determined allegation's wording and the employee's response are fixed | Trigger on `disciplinary_allegations` |
| Investigation evidence is append-only | Trigger, and no update policy |

All of these produce a plain message, which the interface passes through
unchanged. If a control blocks something, the reason is on screen.

## Who can see a case

The employee it concerns, the investigator, the chair, the HR adviser, and
holders of `discipline.read` or `discipline.manage`.

**Not the employee's line manager**, unless they hold one of those roles.
This is deliberate: the manager is often a party to the matter, and a
procedure in which the other side can read the file is not a fair one.

Witness statements marked `is_confidential` are withheld from the employee
themselves, with the reason recorded. Everything else in the investigation
pack is visible to them.

## Warnings expire

`sanction_types.default_validity_months` sets how long each kind of sanction
stays live. `live_sanctions(employee)` returns only those still in force, and
the expiry job moves lapsed ones to `expired`.

An expired warning must not be counted towards escalation — that is the whole
point of a validity period. The interface says so explicitly wherever a
sanction history is shown.

A sanction set aside on appeal becomes `superseded_on_appeal`. It is never
deleted: the record that an appeal succeeded is part of the history.

## Separation of roles by permission

| Permission | Who typically holds it |
|---|---|
| `discipline.read` | HR, auditors |
| `discipline.investigate` | HR officers, company HR |
| `discipline.decide` | Company HR, group HR |
| `discipline.appeal` | **Group HR only** |
| `discipline.manage` | Group HR |

Appeals sit above the office that imposed the sanction, so the appeal is not
decided by the people who made the original decision.

## Suspension

Suspension is recorded on the case (`suspension_start`, `suspension_end`,
`suspension_is_paid`) rather than as a sanction, because it is a neutral
measure taken while a matter is investigated, not a punishment. Record
whether it is paid; that is usually the question that matters.
