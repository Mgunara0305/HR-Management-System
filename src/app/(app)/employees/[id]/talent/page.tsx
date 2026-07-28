import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { cn } from "@/lib/utils";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AddExperienceDialog,
  AddLanguageDialog,
  AddMembershipDialog,
  AddQualificationDialog,
  AddSkillDialog,
  DeleteTalentButton,
} from "./talent-forms";

function ProficiencyDots({ level }: { level: number }) {
  return (
    <span
      className="flex items-center gap-1"
      role="img"
      aria-label={`Proficiency ${level} of 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          aria-hidden
          className={cn(
            "size-2 rounded-full",
            n <= level ? "bg-primary" : "bg-muted",
          )}
        />
      ))}
    </span>
  );
}

export default async function EmployeeTalentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();

  const ctx = await getAccessContext();
  const canManage = ctx.permissions.has(PERMISSIONS.EMPLOYEES_MANAGE);
  const supabase = await getServerSupabase();

  const [
    { data: qualifications },
    { data: skills },
    { data: languages },
    { data: memberships },
    { data: experience },
  ] = await Promise.all([
    supabase
      .from("employee_qualifications")
      .select("*")
      .eq("employee_id", id)
      .order("year_obtained", { ascending: false, nullsFirst: false }),
    supabase
      .from("employee_skills")
      .select("*, skills(name)")
      .eq("employee_id", id)
      .order("current_level", { ascending: false }),
    supabase
      .from("employee_languages")
      .select("*")
      .eq("employee_id", id)
      .order("language"),
    supabase
      .from("professional_memberships")
      .select("*")
      .eq("employee_id", id)
      .order("professional_body"),
    supabase
      .from("work_experience")
      .select("*")
      .eq("employee_id", id)
      .order("start_date", { ascending: false, nullsFirst: false }),
  ]);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Qualifications</CardTitle>
          {canManage ? (
            <CardAction>
              <AddQualificationDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(qualifications ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No qualifications recorded.</p>
          ) : (
            <ul className="grid gap-2">
              {(qualifications ?? []).map((q) => (
                <li
                  key={q.id}
                  className="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">{q.name}</p>
                    <p className="text-muted-foreground">
                      {[
                        q.qualification_type,
                        q.institution,
                        q.year_obtained ? String(q.year_obtained) : null,
                        q.grade,
                        q.expiry_date ? `expires ${formatDate(q.expiry_date)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {canManage ? (
                    <DeleteTalentButton
                      table="employee_qualifications"
                      rowId={q.id}
                      employeeId={id}
                      label={q.name}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Skills</CardTitle>
          {canManage ? (
            <CardAction>
              <AddSkillDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(skills ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No skills recorded.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {(skills ?? []).map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate font-medium">
                    {s.skills?.name ?? "Skill"}
                    {s.years_experience != null ? (
                      <span className="ml-2 font-normal text-muted-foreground">
                        {s.years_experience} yrs
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <ProficiencyDots level={Number(s.current_level ?? 0)} />
                    {canManage ? (
                      <DeleteTalentButton
                        table="employee_skills"
                        rowId={s.id}
                        employeeId={id}
                        label={s.skills?.name ?? "skill"}
                      />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Languages</CardTitle>
          {canManage ? (
            <CardAction>
              <AddLanguageDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(languages ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No languages recorded.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {(languages ?? []).map((l) => (
                <li
                  key={l.id}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <span>
                    <span className="font-medium">{l.language}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · spoken {l.spoken_level} · written {l.written_level}
                    </span>
                  </span>
                  {canManage ? (
                    <DeleteTalentButton
                      table="employee_languages"
                      rowId={l.id}
                      employeeId={id}
                      label={l.language}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Professional memberships</CardTitle>
          {canManage ? (
            <CardAction>
              <AddMembershipDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(memberships ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No memberships recorded.</p>
          ) : (
            <ul className="grid gap-2">
              {(memberships ?? []).map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">{m.professional_body}</p>
                    <p className="text-muted-foreground">
                      {[
                        m.membership_number ? `No. ${m.membership_number}` : null,
                        m.member_since_year ? `since ${m.member_since_year}` : null,
                        m.expiry_date ? `expires ${formatDate(m.expiry_date)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                  {canManage ? (
                    <DeleteTalentButton
                      table="professional_memberships"
                      rowId={m.id}
                      employeeId={id}
                      label={m.professional_body}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Work experience</CardTitle>
          {canManage ? (
            <CardAction>
              <AddExperienceDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(experience ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No previous work experience recorded.</p>
          ) : (
            <ul className="grid gap-2">
              {(experience ?? []).map((w) => (
                <li
                  key={w.id}
                  className="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {w.job_title} · {w.employer}
                    </p>
                    <p className="text-muted-foreground">
                      {formatDate(w.start_date)} – {w.end_date ? formatDate(w.end_date) : "present"}
                      {w.reference_name
                        ? ` · ref ${w.reference_name}${w.reference_phone ? ` (${w.reference_phone})` : ""}`
                        : ""}
                    </p>
                    {w.responsibilities ? (
                      <p className="mt-1 text-muted-foreground">{w.responsibilities}</p>
                    ) : null}
                  </div>
                  {canManage ? (
                    <DeleteTalentButton
                      table="work_experience"
                      rowId={w.id}
                      employeeId={id}
                      label={`${humanise(w.job_title)} at ${w.employer}`}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
