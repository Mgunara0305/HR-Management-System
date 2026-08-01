# Secrets and rotation

**No secret value appears in this document, in the repository, or in any other
document.** Names and locations only. If you find a value anywhere in this
project, that is an incident, not a convenience.

---

## 1. The secrets this system holds

| Name | What it opens | Where it belongs | Blast radius if leaked |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Everything. Bypasses row level security entirely. | Server environment only. **Never** in anything prefixed `NEXT_PUBLIC_`. | Total. Every salary, medical record and grievance in the group. |
| `SUPABASE_DATABASE_URL` | Direct Postgres, as a superuser-adjacent role | Server and local tooling | Total, plus the ability to drop things. |
| `CRON_SECRET` | The `/api/jobs/*` endpoints | Server environment and the scheduler | Someone can trigger payroll-adjacent jobs. Not a data read, but a data *change*. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The public API surface, subject to RLS | Browser, by design | **Not a secret.** Published deliberately. Its safety depends entirely on RLS and on function grants — see the note below. |
| `NEXT_PUBLIC_SUPABASE_URL` | The project endpoint | Browser, by design | Not a secret. |

### The anon key is not a secret, and that is load-bearing

It ships to every browser. Everything that protects data from it is server-side:
row level security, and EXECUTE grants on functions.

That is not theoretical here. The security review found **twenty-nine
`SECURITY DEFINER` functions the anon key could call**, including
`calculate_payroll_run` and `set_employee_compensation` — not because anybody
granted them, but because Postgres grants EXECUTE to PUBLIC by default and
nobody had revoked it. Fixed in migration 106.

Treat any new `SECURITY DEFINER` function as reachable by an anonymous
stranger until you have explicitly revoked it.

---

## 2. Separation between environments

**Every secret must be distinct per environment.** A development service-role
key that also works in production makes every laptop that has ever held it a
production credential — including ones that have since been sold, lost or
handed to a leaver.

| | Development | Staging | Production |
|---|---|---|---|
| Supabase project | separate | separate | separate |
| Service role key | distinct | distinct | distinct |
| Database URL | distinct | distinct | distinct |
| Cron secret | distinct | distinct | distinct |

Staging holds real salary data once it is used for commissioning rehearsal.
Secure it to the production standard or accept that it *is* production data
under a different name.

---

## 3. Rotation

### When rotation is mandatory

- A holder leaves, changes role, or loses a device.
- A key appears in a log, a ticket, a screenshot, a chat message or a commit.
- Before go-live, so that no production key has ever existed on a development
  machine.
- On a schedule: service-role key and cron secret at least annually.

### Rotating the service-role key

1. Generate the new key in the Supabase dashboard.
2. Update the hosting environment. Do **not** update the repository; it is not
   there.
3. Redeploy.
4. Confirm the background jobs still run — they are the only consumer that
   fails silently. Check `job_runs` for a successful entry after the change.
5. Revoke the old key.
6. Record the rotation below. No value.

### Rotating the cron secret

1. Set the new value in the hosting environment and in the scheduler **at the
   same time**. There is no overlap period; a mismatch means every job returns
   401.
2. Trigger one job manually and confirm a 200.
3. Confirm `job_runs` recorded it.

### Rotating the database URL password

1. Change the database password in Supabase.
2. Update the server environment and every local `.env.local` in use.
3. Note that this breaks running scripts mid-flight; do it outside a payroll
   window.

---

## 4. Where secrets must never go

- The repository. `.env.local` is git-ignored and the security review asserts
  it on every run.
- Documentation. Including this file.
- Support tickets and chat. Once pasted, assume compromised and rotate.
- Client-side code. Anything prefixed `NEXT_PUBLIC_` is public by definition —
  the prefix is a declaration, not a request.
- Log output. The logger redacts keys matching `password|token|secret|key`, but
  do not rely on redaction as the primary control.
- Screenshots for UAT evidence. Check before attaching.

---

## 5. Rotation record

Names, dates and who. **No values.**

| Secret | Rotated on | Rotated by | Reason | Old key revoked |
|---|---|---|---|---|
| | | | | |

### Pre-go-live confirmation

- [ ] Every production secret is distinct from development and staging
- [ ] No production secret has ever existed on a development machine
- [ ] `.env.local` is git-ignored in every working copy
- [ ] The service-role key is absent from anything `NEXT_PUBLIC_`
- [ ] Every holder of a production secret is named below

| Secret | Held by | Role |
|---|---|---|
| | | |

```sql
select public.attest_go_live_gate(
  'secrets_rotated_for_production',
  '<name>', '<role>',
  'docs/SECRETS_AND_ROTATION.md rotation record completed <date>');
```
