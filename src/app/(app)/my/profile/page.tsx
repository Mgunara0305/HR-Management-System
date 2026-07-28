import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  AddEmergencyContactDialog,
  DeleteEmergencyContactButton,
  EditEmergencyContactDialog,
} from "./emergency-contact-forms";
import {
  CancelChangeRequestButton,
  RequestChangeDialog,
} from "./change-request-form";

export const metadata: Metadata = { title: "My employee profile" };

const STATUS_BADGES: Record<string, "default" | "secondary" | "destructive"> = {
  active: "default",
  probation: "secondary",
  on_leave: "secondary",
  suspended: "destructive",
  notice: "secondary",
  terminated: "secondary",
};

const REQUEST_BADGES: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "secondary",
  approved: "default",
  applied: "default",
  rejected: "destructive",
  cancelled: "outline",
};

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
}

/** Mask all but the first 2 and last 3 characters of an identity number. */
function maskIdentifier(value: string): string {
  const v = value.trim();
  if (v.length <= 5) return "•".repeat(v.length);
  return `${v.slice(0, 2)}${"•".repeat(v.length - 5)}${v.slice(-3)}`;
}

function humanise(value: string | null | undefined): string {
  return value ? value.replaceAll("_", " ") : "—";
}

function Field({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value ?? "—"}</dd>
    </div>
  );
}

export default async function MyProfilePage() {
  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader
          title="My employee profile"
          description="Your employee record, employment details, and change requests."
        />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account. Contact HR."
        />
      </div>
    );
  }

  const [
    { data: employee },
    { data: assignment },
    { data: contract },
    { data: identity },
    { data: addresses },
    { data: contacts },
    { data: qualifications },
    { data: skills },
    { data: languages },
    { data: requests },
    { data: history },
  ] = await Promise.all([
    supabase.from("employees").select("*").eq("id", employeeId).maybeSingle(),
    supabase
      .from("employee_assignments")
      .select("*")
      .eq("employee_id", employeeId)
      .is("effective_to", null)
      .eq("assignment_type", "primary")
      .maybeSingle(),
    supabase
      .from("employee_contracts")
      .select("*")
      .eq("employee_id", employeeId)
      .eq("status", "active")
      .maybeSingle(),
    supabase
      .from("employee_identity_details")
      .select("*")
      .eq("employee_id", employeeId)
      .maybeSingle(),
    supabase
      .from("employee_addresses")
      .select("*")
      .eq("employee_id", employeeId)
      .order("kind")
      .order("is_current", { ascending: false }),
    supabase
      .from("emergency_contacts")
      .select("*")
      .eq("employee_id", employeeId)
      .order("priority")
      .order("full_name"),
    supabase
      .from("employee_qualifications")
      .select("*")
      .eq("employee_id", employeeId)
      .order("year_obtained", { ascending: false, nullsFirst: false }),
    supabase
      .from("employee_skills")
      .select("*, skills(name, category)")
      .eq("employee_id", employeeId),
    supabase
      .from("employee_languages")
      .select("*")
      .eq("employee_id", employeeId)
      .order("language"),
    supabase
      .from("employee_change_requests")
      .select("*")
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("employee_history")
      .select("id, change_type, effective_date, reason, created_at")
      .eq("employee_id", employeeId)
      .order("effective_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (!employee) {
    return (
      <div>
        <PageHeader title="My employee profile" />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account. Contact HR."
        />
      </div>
    );
  }

  // Names for the employment section (each read passes RLS on its own).
  const [departmentName, branchName, managerName] = await Promise.all([
    assignment?.department_id
      ? supabase
          .from("departments")
          .select("name")
          .eq("id", assignment.department_id)
          .maybeSingle()
          .then((r) => r.data?.name ?? null)
      : Promise.resolve(null),
    assignment?.branch_id
      ? supabase
          .from("branches")
          .select("name")
          .eq("id", assignment.branch_id)
          .maybeSingle()
          .then((r) => r.data?.name ?? null)
      : Promise.resolve(null),
    assignment?.manager_employee_id
      ? supabase
          .from("employees")
          .select("first_name, surname, preferred_name")
          .eq("id", assignment.manager_employee_id)
          .maybeSingle()
          .then((r) => (r.data ? employeeDisplayName(r.data) : null))
      : Promise.resolve(null),
  ]);

  const currentAddress =
    (addresses ?? []).find((a) => a.kind === "residential" && a.is_current) ??
    (addresses ?? []).find((a) => a.is_current) ??
    null;

  const sortedSkills = [...(skills ?? [])].sort((a, b) =>
    (a.skills?.name ?? "").localeCompare(b.skills?.name ?? ""),
  );

  return (
    <div className="grid gap-6">
      <PageHeader
        title="My employee profile"
        description="Your employee record as HR holds it. Corrections travel through a change request so everything stays auditable."
      >
        <RequestChangeDialog
          employeeId={employee.id}
          current={{
            title: employee.title,
            first_name: employee.first_name,
            surname: employee.surname,
            preferred_name: employee.preferred_name,
            marital_status: employee.marital_status,
            phone: employee.phone,
            alt_phone: employee.alt_phone,
            personal_email: employee.personal_email,
            line1: currentAddress?.line1 ?? null,
            line2: currentAddress?.line2 ?? null,
            city: currentAddress?.city ?? null,
            province: currentAddress?.province ?? null,
          }}
        />
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Personal & contact summary */}
        <Card>
          <CardHeader>
            <CardTitle>Personal &amp; contact</CardTitle>
            <CardDescription>
              To correct any of these details, use “Request a change”.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Field
                label="Full name"
                value={[employee.title, employee.first_name, employee.middle_names, employee.surname]
                  .filter(Boolean)
                  .join(" ")}
              />
              <Field label="Preferred name" value={employee.preferred_name} />
              <Field label="Employee number" value={employee.employee_number} />
              <Field label="Gender" value={humanise(employee.gender)} />
              <Field
                label="Date of birth"
                value={formatDate(employee.date_of_birth)}
              />
              <Field label="Nationality" value={employee.nationality} />
              <Field
                label="Marital status"
                value={humanise(employee.marital_status)}
              />
              <Field label="Phone" value={employee.phone} />
              <Field label="Alternative phone" value={employee.alt_phone} />
              <Field label="Personal email" value={employee.personal_email} />
              <Field label="Work email" value={employee.work_email} />
            </dl>
          </CardContent>
        </Card>

        {/* Employment */}
        <Card>
          <CardHeader>
            <CardTitle>Employment</CardTitle>
            <CardDescription>
              Your current placement and contract.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Field label="Job title" value={assignment?.job_title} />
              <Field label="Department" value={departmentName} />
              <Field label="Branch" value={branchName} />
              <Field label="Manager" value={managerName} />
              <Field
                label="Hire date"
                value={formatDate(employee.original_hire_date)}
              />
              <Field
                label="Employment type"
                value={humanise(employee.employment_type)}
              />
              <Field
                label="Status"
                value={
                  <Badge
                    variant={STATUS_BADGES[employee.employment_status] ?? "secondary"}
                  >
                    {humanise(employee.employment_status)}
                  </Badge>
                }
              />
              <Field
                label="Contract start"
                value={contract ? formatDate(contract.start_date) : "—"}
              />
              <Field
                label="Contract end"
                value={
                  contract
                    ? contract.end_date
                      ? formatDate(contract.end_date)
                      : "Open-ended"
                    : "—"
                }
              />
              <Field
                label="Probation ends"
                value={contract ? formatDate(contract.probation_end) : "—"}
              />
            </dl>
          </CardContent>
        </Card>

        {/* Qualifications, skills, languages */}
        <Card>
          <CardHeader>
            <CardTitle>Qualifications, skills &amp; languages</CardTitle>
            <CardDescription>
              Read-only — contact HR to add or correct entries.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                Qualifications
              </h3>
              {(qualifications ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No qualifications recorded.
                </p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {(qualifications ?? []).map((q) => (
                    <li key={q.id}>
                      {q.name}
                      <span className="text-muted-foreground">
                        {q.institution ? ` · ${q.institution}` : ""}
                        {q.year_obtained ? ` · ${q.year_obtained}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                Skills
              </h3>
              {sortedSkills.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No skills recorded.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {sortedSkills.map((s) => (
                    <Badge key={s.id} variant="outline">
                      {s.skills?.name ?? "Skill"} · {Number(s.current_level ?? 0)}/5
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                Languages
              </h3>
              {(languages ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No languages recorded.
                </p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {(languages ?? []).map((l) => (
                    <li key={l.id}>
                      {l.language}
                      <span className="text-muted-foreground">
                        {` · spoken ${l.spoken_level} · written ${l.written_level}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Addresses + identity */}
        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>My addresses</CardTitle>
              <CardDescription>
                Request an address change to update these.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {(addresses ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No addresses on record.
                </p>
              ) : (
                <ul className="grid gap-3">
                  {(addresses ?? []).map((a) => (
                    <li key={a.id} className="text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-medium capitalize">{a.kind}</span>
                        {a.is_current ? (
                          <Badge variant="outline">Current</Badge>
                        ) : (
                          <Badge variant="ghost">Previous</Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground">
                        {[a.line1, a.line2, a.city, a.province, a.country_code]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Identity documents</CardTitle>
              <CardDescription>
                Shown masked for your protection. Corrections to identity
                details require HR.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {identity ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <Field
                    label="National ID"
                    value={
                      identity.national_id ? (
                        <span className="font-mono">
                          {maskIdentifier(identity.national_id)}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                  <Field
                    label="Passport"
                    value={
                      identity.passport_number ? (
                        <span className="font-mono">
                          {maskIdentifier(identity.passport_number)}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                  <Field
                    label="Passport expiry"
                    value={formatDate(identity.passport_expiry)}
                  />
                  <Field
                    label="Driving licence"
                    value={
                      identity.driving_licence_number ? (
                        <span className="font-mono">
                          {maskIdentifier(identity.driving_licence_number)}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No identity documents on record.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Emergency contacts */}
      <Card>
        <CardHeader>
          <CardTitle>My emergency contacts</CardTitle>
          <CardDescription>
            You maintain these yourself — changes take effect immediately.
          </CardDescription>
          <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
            <AddEmergencyContactDialog />
          </div>
        </CardHeader>
        <CardContent>
          {(contacts ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No emergency contacts yet. Add at least one so we know who to
              reach in an emergency.
            </p>
          ) : (
            <ul className="grid gap-2">
              {(contacts ?? []).map((c) => (
                <li
                  key={c.id}
                  className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{c.full_name}</span>
                      <Badge variant="outline">{c.relationship}</Badge>
                      {c.is_next_of_kin ? (
                        <Badge variant="secondary">Next of kin</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {c.phone}
                      {c.alt_phone ? ` · ${c.alt_phone}` : ""}
                      {c.email ? ` · ${c.email}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <EditEmergencyContactDialog contact={c} />
                    <DeleteEmergencyContactButton contact={c} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Change requests */}
      <Card>
        <CardHeader>
          <CardTitle>My change requests</CardTitle>
          <CardDescription>
            Requests you have raised and what HR decided.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(requests ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No change requests yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Effective</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Decision note</TableHead>
                    <TableHead className="w-px" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(requests ?? []).map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="capitalize">
                        {humanise(r.request_type)}
                      </TableCell>
                      <TableCell>{formatDate(r.created_at)}</TableCell>
                      <TableCell>{formatDate(r.effective_date)}</TableCell>
                      <TableCell>
                        <Badge variant={REQUEST_BADGES[r.status] ?? "secondary"}>
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-muted-foreground">
                        {r.decision_note ?? "—"}
                      </TableCell>
                      <TableCell>
                        {r.status === "pending" ? (
                          <CancelChangeRequestButton requestId={r.id} />
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Employment history */}
      <Card>
        <CardHeader>
          <CardTitle>My employment history</CardTitle>
          <CardDescription>
            Key movements on your record, most recent first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(history ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No history recorded yet.
            </p>
          ) : (
            <ol className="grid gap-0">
              {(history ?? []).map((h, index) => (
                <li
                  key={h.id}
                  className={`relative border-l pl-4 ${
                    index === (history ?? []).length - 1 ? "pb-0" : "pb-4"
                  }`}
                >
                  <span
                    className="absolute -left-[5px] top-1.5 size-2.5 rounded-full bg-primary"
                    aria-hidden
                  />
                  <p className="text-sm font-medium capitalize">
                    {humanise(h.change_type)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(h.effective_date)}
                    {h.reason ? ` · ${h.reason}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
