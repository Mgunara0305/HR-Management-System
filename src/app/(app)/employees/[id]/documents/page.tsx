import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { uuidSchema } from "@/lib/validation";
import {
  fetchAccessTrail,
  fetchEmployeeDocumentData,
} from "@/domains/documents/queries";
import { DocumentsSection } from "@/components/documents/documents-section";

export const metadata: Metadata = { title: "Employee documents" };

/**
 * Documents tab for one employee. Visibility is decided entirely by RLS:
 * the employee read below returns null both for unknown ids and for
 * employees the caller may not see, and both cases 404.
 */
export default async function EmployeeDocumentsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employee } = await supabase
    .from("employees")
    .select("id, company_id, employment_type")
    .eq("id", id)
    .maybeSingle();
  if (!employee) notFound();

  const [{ data: canManageRpc }, { data: selfEmployeeId }] = await Promise.all([
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.DOCUMENTS_MANAGE,
      target_company: employee.company_id,
    }),
    supabase.rpc("current_employee_id"),
  ]);
  const canManage = Boolean(canManageRpc);
  const isSelf = selfEmployeeId === employee.id;

  const [data, accessTrail] = await Promise.all([
    fetchEmployeeDocumentData(employee, { canManage, isSelf }),
    canManage ? fetchAccessTrail(employee.id) : Promise.resolve(null),
  ]);

  return (
    <DocumentsSection
      employeeId={employee.id}
      heading="Documents"
      description="Files on record for this employee, grouped by category."
      groups={data.groups}
      archived={data.archived}
      checklist={data.checklist}
      uploadCategories={data.uploadCategories}
      canManage={canManage}
      accessTrail={accessTrail}
    />
  );
}
