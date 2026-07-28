# Policies and Acknowledgement Guide

## Versions, not documents

A policy is an identity — a code, a title, an owner, a review cycle. What
people actually agree to is a **version**, and an acknowledgement points at
the version rather than the policy.

That distinction is the whole design. If a policy could be edited in place,
"the employee acknowledged the code of conduct" would mean nothing a year
later: nobody could say what text they saw. A published version is therefore
immutable — its body, document, effective date and version number cannot
change. Correcting a policy means issuing version 2.

Editorial fields (the summary of changes, the owner, the review cycle) stay
editable, because they describe the version rather than bind anyone.

## Publishing

```
draft → approved by someone → published → superseded
```

`publish_policy_version(version)` requires that the version has been approved,
closes the previous published version the day before the new one takes effect,
and notifies everyone in its audience that they need to read it.

Approval is required before publication because a policy binds people; one
person should not be able to write and impose a rule alone.

## Audiences

A version either applies to everyone (`applies_to_all`) or to the groups
listed in `policy_audiences` — by department, grade, position, branch or
employment type. Only that audience is asked to acknowledge it.

## Acknowledgement

`policy_acknowledgements` is append-only. An acknowledgement cannot be
back-dated, edited or deleted, and the same version cannot be acknowledged
twice. It records the method (in-app, signed document, training) and, where
relevant, the signed document itself.

`outstanding_policy_acknowledgements(employee)` computes what a person still
owes, with a due date derived from the version's effective date plus its
`acknowledgement_due_days`, and an `is_overdue` flag. Nothing is tracked in a
separate table that could drift out of step.

Employees see their own outstanding list at `/my/policies` alongside the
policy text; `policies.report` holders see coverage across the workforce.

## Reading is not optional, but it must be possible

Policies are readable by everyone in company scope — `policies.read` is
granted to every role including `viewer`. A rule nobody can read cannot fairly
be enforced, and a disciplinary case that cites a policy the employee had no
access to is not a case worth bringing.

Drafts are the exception: an unpublished version is visible only to
`policies.manage` holders, because it is not yet a rule.

## Permissions

| Action | Permission |
|---|---|
| Read published policies | `policies.read` (everyone) |
| Create, approve and publish versions | `policies.manage` |
| Report on acknowledgement coverage | `policies.report` |
| Acknowledge a policy | The employee, for themselves |
