# Assets, Helpdesk and Letters Guide

## Assets

An asset assignment is an **accountability record**: it says a named person
holds a specific item. So:

- **One live holder per asset**, enforced by a partial unique index. Anything
  else and the record means nothing.
- An asset that is not available cannot be issued — the database says what
  state it is actually in.
- The asset's own status and condition follow its assignments automatically:
  issued → assigned, returned → available, and the condition recorded on
  return is carried across.
- **Acknowledgement is the employee's own act.** `acknowledge_asset_assignment`
  lets them confirm receipt and nothing else about the assignment; they
  cannot acknowledge an item issued to somebody else.

### Loss, damage and recovery

Recovering the cost of a lost or damaged item is a deduction from someone's
pay, so it is a decision rather than a default:

- it requires a stated amount and reasoning of at least ten characters;
- it cannot exceed the estimated cost;
- **once taken, the amount is frozen** — a change is a new decision, not an
  edit to the old one.

`outstanding_assets(employee)` lists what someone still holds and feeds the
offboarding clearance list.

## Helpdesk

Service levels are configuration: `helpdesk_sla_targets` holds a response and
resolution target per priority, optionally per category, effective-dated.

**The target is stamped onto the ticket when it opens.** Changing the target
later does not move an open ticket's deadline — otherwise a breached ticket
could be made to look compliant by editing a config row, which is exactly
what an SLA is supposed to prevent.

The first reply to the employee records the first response, whatever else is
happening. Resolving requires a note saying what was done. Only the person
who raised a ticket can rate the answer, and only once it is resolved.

`helpdesk_sla_performance` returns the measures with a `note` column: the
satisfaction average carries a warning when there are too few ratings to read
anything into it.

**A ticket is visible to its raiser, its assignee and helpdesk handlers — not
to the raiser's manager.** Tickets are frequently about the manager.

## Letters

A generated letter is a statement the organisation makes about a person, and
people rely on them — a bank reads an employment confirmation.

- **Templates are versioned and approved before use.** An approved version's
  body, subject and declared fields cannot be edited; a correction is a new
  version.
- **Merge fields are declared per version.** A field not in
  `allowed_fields` is not substituted, and its placeholder stays visible — so
  a template referencing something it may not use is obviously wrong rather
  than quietly producing an empty sentence.
- **A letter that discloses pay requires `employees.read_compensation`.**
  Gating on the template's `discloses_compensation` flag rather than its
  category means a template cannot smuggle salary into a "general" letter.
- **The issued text is stored, not re-rendered.** Reprinting a letter cannot
  produce something different from what was sent, even if the template has
  since changed.
- An issued letter can be **voided with a reason** and regenerated. It cannot
  be edited.

An employee sees the letters issued to them, once issued.

## Permissions

| Action | Permission |
|---|---|
| View the asset register | `assets.read` |
| Issue and receive assets | `assets.assign` |
| Manage the register | `assets.manage` |
| Decide loss, damage and recovery | `assets.write_off` |
| Raise a ticket | `helpdesk.raise` (every employee role) |
| Handle tickets | `helpdesk.handle` |
| Configure categories and service levels | `helpdesk.admin` |
| Generate letters | `letters.generate` |
| Issue letters | `letters.issue` |
| Create and approve templates | `letters.configure` |
