import Link from "next/link";
import { Suspense } from "react";
import { Building2, CalendarDays, IdCard, Mail, Phone } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { StatusBadge } from "@/components/ui/status-badge";
import { Card } from "@/components/ui/card";

/**
 * The signed-in person's own card, in the dashboard's right rail.
 *
 * **This is self-service data only.** It resolves `current_employee_id` and
 * reads that one row, so it shows the viewer their own record and cannot show
 * anybody else's. That matters: the reference design puts a photo, a job title
 * and contact details in this position, and the same panel populated from an
 * arbitrary employee would have to answer the whole employee-visibility
 * question. Scoped this way there is no question to answer, and row level
 * security is the backstop rather than the argument.
 *
 * Not everyone signed in has an employee record — an IT administrator or an
 * external auditor may have none — so the whole rail is optional and simply
 * does not render for them.
 */
export function ProfileRail() {
  return (
    <Suspense fallback={<ProfileRailSkeleton />}>
      <ProfileCard />
    </Suspense>
  );
}

async function ProfileCard() {
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) return null;

  const { data: employee } = await supabase
    .from("employees")
    .select(
      "id, first_name, surname, preferred_name, employee_number, work_email, phone, employment_status, original_hire_date, companies(name)",
    )
    .eq("id", employeeId)
    .maybeSingle();
  if (!employee) return null;

  const { data: assignment } = await supabase
    .from("employee_assignments")
    .select("job_title, departments(name)")
    .eq("employee_id", employeeId)
    .eq("assignment_type", "primary")
    .is("effective_to", null)
    .maybeSingle();

  const name = employeeDisplayName(employee);
  const initials =
    [employee.first_name?.[0], employee.surname?.[0]].filter(Boolean).join("") ||
    "?";

  return (
    <Card className="p-5">
      <div className="flex flex-col items-center text-center">
        {/* Initials rather than a photograph. Employee photos live in private
            storage behind signed URLs, and minting one on every dashboard load
            to decorate a card is not a good trade. */}
        <span
          aria-hidden
          className="flex size-16 items-center justify-center rounded-full bg-primary text-xl font-semibold text-primary-foreground"
        >
          {initials.toUpperCase()}
        </span>
        <p className="mt-3 text-base font-semibold">{name}</p>
        {assignment?.job_title && (
          <p className="text-sm text-muted-foreground">{assignment.job_title}</p>
        )}
        <div className="mt-2">
          <StatusBadge status={employee.employment_status} variant="filled" />
        </div>
        <Link
          href="/my/profile"
          className="mt-3 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          My profile
        </Link>
      </div>

      <dl className="mt-5 grid gap-3 border-t pt-4 text-sm">
        <Detail icon={IdCard} label="Employee number">
          <span className="font-mono text-xs">{employee.employee_number}</span>
        </Detail>
        {assignment?.departments?.name && (
          <Detail icon={Building2} label="Department">
            {assignment.departments.name}
          </Detail>
        )}
        {employee.work_email && (
          <Detail icon={Mail} label="Work email">
            <span className="break-all">{employee.work_email}</span>
          </Detail>
        )}
        {employee.phone && (
          <Detail icon={Phone} label="Phone">
            {employee.phone}
          </Detail>
        )}
        {employee.original_hire_date && (
          <Detail icon={CalendarDays} label="Joined">
            {new Date(employee.original_hire_date).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </Detail>
        )}
      </dl>
    </Card>
  );
}

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-foreground">{children}</dd>
      </div>
    </div>
  );
}

function ProfileRailSkeleton() {
  return (
    <Card className="p-5" aria-hidden>
      <div className="flex flex-col items-center">
        <div className="size-16 rounded-full bg-muted" />
        <div className="mt-3 h-4 w-32 rounded bg-muted" />
        <div className="mt-2 h-3 w-24 rounded bg-muted/60" />
      </div>
      <div className="mt-5 grid gap-3 border-t pt-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-8 rounded bg-muted/40" />
        ))}
      </div>
    </Card>
  );
}
