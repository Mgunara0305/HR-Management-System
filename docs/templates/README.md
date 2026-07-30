# Commissioning templates

Blank by design. **No template here contains a figure**, and none should ever be
committed with one filled in from a guess — a plausible number in a template
gets copied, and by the time anybody checks it has a source reference next to it
and looks authorised.

Each template asks for the same three things alongside the numbers:

- **where the figure came from** — the instrument or policy, by number and date
- **who transcribed it** and **who checked it against the source**
- **who authorised its use**

The database enforces all three. A rule cannot be verified or approved without
an attached source document, and it refuses any two of enter / verify / approve
being the same person unless an emergency override is recorded first.

Fill a copy, do not edit these. Then transfer into
`config/statutory-rates.json` and run:

```bash
node scripts/commission-rates.mjs             # validates, changes nothing
node scripts/commission-rates.mjs --confirm   # creates DRAFTS only
```

Applying creates drafts. It does not commission anything.
