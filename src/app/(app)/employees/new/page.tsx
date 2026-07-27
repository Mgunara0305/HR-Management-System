import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  WizardStepper,
  StepPersonalForm,
  StepAssignmentForm,
  StepTalentForm,
  StepFamilyForm,
  StepDocumentsForm,
  StepReview,
  DiscardDraftButton,
} from "./wizard-forms";

export const metadata: Metadata = { title: "New employee" };

const WIZARD_STEPS = [
  "Personal & identity",
  "Organisation & contract",
  "Qualifications & skills",
  "Family & beneficiaries",
  "Documents",
  "Review & confirm",
] as const;

export default async function NewEmployeePage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string; step?: string }>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.EMPLOYEES_MANAGE);
  const activeCompany = await getActiveCompany(ctx);
  const supabase = await getServerSupabase();

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Select or create a company before adding employees."
      />
    );
  }

  // No draft selected: show resumable drafts + start button.
  if (!params.draft) {
    const { data: drafts } = await supabase
      .from("employees")
      .select("id, first_name, surname, created_at, updated_at")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "draft")
      .order("updated_at", { ascending: false });

    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="New employee"
          description={`Guided registration for ${activeCompany.name}. Drafts save as you go and can be resumed any time.`}
        >
          <Button asChild>
            <Link href="/employees/new?draft=start&step=1">Start new registration</Link>
          </Button>
        </PageHeader>

        {(drafts ?? []).length === 0 ? (
          <EmptyState
            title="No drafts in progress"
            description="Start a new registration; you can pause after any step."
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Resume a draft</CardTitle>
              <CardDescription>Unfinished registrations for this company.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2">
              {(drafts ?? []).map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <div>
                    <p className="font-medium">
                      {(d.first_name || d.surname)
                        ? `${d.first_name} ${d.surname}`.trim()
                        : "Unnamed draft"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Last edited {new Date(d.updated_at).toLocaleString("en-GB")}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button asChild size="sm" variant="secondary">
                      <Link href={`/employees/new?draft=${d.id}&step=1`}>Resume</Link>
                    </Button>
                    <DiscardDraftButton employeeId={d.id} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  const step = Math.min(6, Math.max(1, Number(params.step) || 1));
  const isNew = params.draft === "start";

  // Load draft context when resuming.
  const draft = isNew
    ? null
    : (
        await supabase
          .from("employees")
          .select("*")
          .eq("id", params.draft)
          .single()
      ).data;

  if (!isNew && !draft) {
    return (
      <EmptyState
        title="Draft not found"
        description="It may have been finalised or discarded."
      >
        <Button asChild variant="outline"><Link href="/employees/new">Back to drafts</Link></Button>
      </EmptyState>
    );
  }
  if (draft && draft.record_status !== "draft") {
    return (
      <EmptyState
        title="Already finalised"
        description="This record is no longer a draft."
      >
        <Button asChild><Link href={`/employees/${draft.id}`}>Open employee profile</Link></Button>
      </EmptyState>
    );
  }

  // Per-step data
  const draftId = draft?.id ?? null;
  const [identity, assignment, contract, quals, skills, dependants, beneficiaries,
         departments, branches, grades, positions, managers, categories, documents] =
    draftId
      ? await Promise.all([
          supabase.from("employee_identity_details").select("*").eq("employee_id", draftId).maybeSingle(),
          supabase.from("employee_assignments").select("*").eq("employee_id", draftId).is("effective_to", null).maybeSingle(),
          supabase.from("employee_contracts").select("*").eq("employee_id", draftId).eq("status", "draft").maybeSingle(),
          supabase.from("employee_qualifications").select("*").eq("employee_id", draftId).order("created_at"),
          supabase.from("employee_skills").select("*, skills(name)").eq("employee_id", draftId),
          supabase.from("dependants").select("*").eq("employee_id", draftId).order("created_at"),
          supabase.from("beneficiaries").select("*").eq("employee_id", draftId).order("created_at"),
          supabase.from("departments").select("id, name").eq("company_id", activeCompany.id).eq("is_archived", false).order("name"),
          supabase.from("branches").select("id, name").eq("company_id", activeCompany.id).eq("is_archived", false).order("name"),
          supabase.from("job_grades").select("id, name").eq("company_id", activeCompany.id).eq("is_archived", false).order("level_rank"),
          supabase.from("positions").select("id, title").eq("company_id", activeCompany.id).eq("is_archived", false).order("title"),
          supabase.from("employees").select("id, first_name, surname, employee_number").eq("company_id", activeCompany.id).eq("record_status", "active").order("surname"),
          supabase.from("document_categories").select("*").order("name"),
          supabase.from("documents").select("*, document_categories(name)").eq("employee_id", draftId).eq("status", "active"),
        ])
      : [null, null, null, null, null, null, null,
         await supabase.from("departments").select("id, name").eq("company_id", activeCompany.id).eq("is_archived", false).order("name"),
         null, null, null, null, null, null];

  const managerOptions = (managers && "data" in managers ? managers.data ?? [] : []).map((m) => ({
    id: m.id,
    label: `${employeeDisplayName(m)} (${m.employee_number ?? "—"})`,
  }));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={draft ? `New employee — ${employeeDisplayName(draft) || "draft"}` : "New employee"}
        description={`Step ${step} of 6 · ${WIZARD_STEPS[step - 1]} · ${activeCompany.name}`}
      >
        <Button asChild variant="ghost">
          <Link href="/employees/new">Save & exit</Link>
        </Button>
      </PageHeader>

      <WizardStepper steps={[...WIZARD_STEPS]} current={step} draftId={draftId} />

      <div className="mt-6">
        {step === 1 ? (
          <StepPersonalForm companyId={activeCompany.id} draft={draft} identity={identity && "data" in identity ? identity.data : null} />
        ) : !draftId ? (
          <EmptyState title="Complete step 1 first" description="Personal details create the draft that later steps attach to." />
        ) : step === 2 ? (
          <StepAssignmentForm
            employeeId={draftId}
            draft={draft!}
            assignment={assignment && "data" in assignment ? assignment.data : null}
            contract={contract && "data" in contract ? contract.data : null}
            departments={departments && "data" in departments ? departments.data ?? [] : []}
            branches={branches && "data" in branches ? branches!.data ?? [] : []}
            grades={grades && "data" in grades ? grades!.data ?? [] : []}
            positions={positions && "data" in positions ? positions!.data ?? [] : []}
            managers={managerOptions}
          />
        ) : step === 3 ? (
          <StepTalentForm
            employeeId={draftId}
            qualifications={quals && "data" in quals ? quals.data ?? [] : []}
            skills={(skills && "data" in skills ? skills.data ?? [] : []) as never}
          />
        ) : step === 4 ? (
          <StepFamilyForm
            employeeId={draftId}
            dependants={dependants && "data" in dependants ? dependants.data ?? [] : []}
            beneficiaries={beneficiaries && "data" in beneficiaries ? beneficiaries.data ?? [] : []}
          />
        ) : step === 5 ? (
          <StepDocumentsForm
            employeeId={draftId}
            categories={categories && "data" in categories ? categories.data ?? [] : []}
            documents={(documents && "data" in documents ? documents.data ?? [] : []) as never}
          />
        ) : (
          <StepReview
            employeeId={draftId}
            draft={draft!}
            assignment={assignment && "data" in assignment ? assignment.data : null}
            contract={contract && "data" in contract ? contract.data : null}
            counts={{
              qualifications: (quals && "data" in quals ? quals.data ?? [] : []).length,
              skills: (skills && "data" in skills ? skills.data ?? [] : []).length,
              dependants: (dependants && "data" in dependants ? dependants.data ?? [] : []).length,
              beneficiaries: (beneficiaries && "data" in beneficiaries ? beneficiaries.data ?? [] : []).length,
              documents: (documents && "data" in documents ? documents.data ?? [] : []).length,
            }}
            departments={departments && "data" in departments ? departments.data ?? [] : []}
          />
        )}
      </div>

      {draftId ? (
        <div className="mt-6 flex justify-between">
          {step > 1 ? (
            <Button asChild variant="outline">
              <Link href={`/employees/new?draft=${draftId}&step=${step - 1}`}>Back</Link>
            </Button>
          ) : (
            <span />
          )}
          {step < 6 ? (
            <Button asChild variant="secondary">
              <Link href={`/employees/new?draft=${draftId}&step=${step + 1}`}>
                {step >= 3 && step <= 5 ? "Skip / next" : "Next"}
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
