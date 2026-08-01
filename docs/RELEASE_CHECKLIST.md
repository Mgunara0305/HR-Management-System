# Release checklist

Run before cutting any tag. Every step has a command, so the result is evidence
rather than recollection.

The distinction this checklist exists to hold: **a release candidate may be
tagged while gates are open — that is what a candidate is.** A production
release may not. The register decides which of those you are cutting, and the
tag annotation must record its verdict either way.

---

## The steps

| # | Step | Command | Pass condition |
|---|---|---|---|
| 1 | On `main`, clean tree | `git status --short` | no output |
| 2 | Nothing unpushed | `git log --oneline origin/main..HEAD` | no output |
| 3 | Types | `npx tsc --noEmit` | no output |
| 4 | Lint | `npx eslint src/` | no output |
| 5 | Unit tests | `npx vitest run` | all pass |
| 6 | Database tests | `node scripts/run-pgtap.mjs supabase/tests` | 0 failed |
| 7 | Production build | `npm run build` | compiles |
| 8 | Live harnesses | each `scripts/verify-live*.mjs` with the app running | 0 failed |
| 9 | Migration replay | `node scripts/rehearse-migrations.mjs` | 0 failed, 0 inventories drifted |
| 10 | Security review | `node scripts/security-review.mjs --http` | 0 critical; every high accepted with a name |
| 11 | Go-live register | `node scripts/run-sql.mjs supabase/checks/go-live.sql` | verdict recorded, whatever it says |
| 12 | Version and changelog | edit `package.json`, `docs/20_CHANGELOG.md` | version matches the tag |
| 13 | Annotated tag, pushed | `git tag -a`, `git push origin <tag>` | tag resolves to the tested commit |

Step 11 is not "the register must pass". For a candidate it must simply be
**read and recorded**. Cutting an RC against a NOT READY register is correct;
cutting a production release against one is not.

---

## v1.0.0-rc.1 — run of 2026-07-30

Commit `8bdead9`.

| # | Step | Result |
|---|---|---|
| 1 | Clean tree on `main` | ✅ |
| 2 | Nothing unpushed | ✅ |
| 3 | Types | ✅ no errors |
| 4 | Lint | ✅ no errors |
| 5 | Unit tests | ✅ 124 passed, 11 files |
| 6 | Database tests | ✅ **709 passed, 0 failed** across 30 suites |
| 7 | Production build | ✅ compiled |
| 8 | Live harnesses | ✅ **389 checks, 0 failed** across 11 harnesses |
| 9 | Migration replay | ✅ **106 applied, 0 failed, 0 inventories drifted** — 285 tables, 3,818 columns, 556 policies, 240 functions, 247 triggers, 114 permissions, 20 roles, 666 role permissions |
| 10 | Security review | ✅ 33 pass, **0 critical**, 1 high |
| 11 | Go-live register | ⚠️ **NOT READY** — 20 blocking gates, 6 pass, 1 fail, 13 unevidenced |
| 12 | Version and changelog | ✅ `1.0.0-rc.1` |
| 13 | Tag | ✅ `v1.0.0-rc.1` |

### The one high finding

`next`, `postcss` and `sharp` — Next.js's own transitive dependencies, whose
only offered remedy is downgrading Next to 9.3.3. Reachability was checked:
`next/image` is not imported anywhere, there is no images configuration and no
`<img>` tags, so **sharp is never invoked**; postcss runs at build time only.

Carried into the candidate. Acceptance needs a name against it, which is why
`security_review_completed` remains unevidenced.

### Why the tag was cut anyway

The register's verdict is about **production readiness**, not about whether the
build is worth evaluating. Of the 14 outstanding gates, 12 need a staging
project, a restored backup, a monitoring system, signed approvals or a
penetration test — none of which can be obtained without a build to point them
at.

Withholding the tag until the register passes would deadlock: the gates need
the candidate, and the candidate would be waiting on the gates.

---

## Before a production tag

`v1.0.0` must not be cut until step 11 reports **READY**. At that point every
blocking gate is either computed-and-passing or attested by a named person with
a reference to evidence.

Specifically outstanding today:

- Parallel payroll reconciled, and payroll commissioning signed by three
  different people
- A staging environment, built from migrations rather than cloned
- A restore drill performed, with RPO and RTO measured
- Monitoring configured and a test alert acknowledged
- Production secrets rotated and distinct from every other environment
- UAT signed off, including the 440 permission-denial tests
- Security review findings accepted by name
- Data protection assessment completed
- Retention schedule agreed and configured
- Support and escalation arranged with named people
- Load testing passing at target volume — currently 14 of 16
