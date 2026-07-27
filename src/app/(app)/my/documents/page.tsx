import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import { fetchEmployeeDocumentData } from "@/domains/documents/queries";
import { DocumentsSection } from "@/components/documents/documents-section";
import { UploadDocumentDialog } from "@/components/documents/upload-document-dialog";
import { EmptyState, PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "My documents" };

/**
 * The signed-in employee's own documents. Runs in self mode: uploads are
 * limited to categories flagged employee_can_upload, and RLS already
 * filters out categories the employee may not view.
 */
export default async function MyDocumentsPage() {
  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  const { data: employee } = employeeId
    ? await supabase
        .from("employees")
        .select("id, company_id, employment_type")
        .eq("id", employeeId)
        .maybeSingle()
    : { data: null };

  if (!employee) {
    return (
      <div>
        <PageHeader
          title="My documents"
          description="Your personal documents as HR holds them."
        />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account."
        />
      </div>
    );
  }

  const data = await fetchEmployeeDocumentData(employee, {
    canManage: false,
    isSelf: true,
  });

  return (
    <div>
      <PageHeader
        title="My documents"
        description="Your personal documents as HR holds them, plus anything you are required to provide."
      >
        <UploadDocumentDialog
          employeeId={employee.id}
          categories={data.uploadCategories}
        />
      </PageHeader>
      <DocumentsSection
        employeeId={employee.id}
        groups={data.groups}
        archived={data.archived}
        checklist={data.checklist}
        uploadCategories={data.uploadCategories}
        canManage={false}
        showUpload={false}
      />
    </div>
  );
}
