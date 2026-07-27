import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { formatDateTime } from "@/domains/employees/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shell/page-header";
import { AddNoteDialog, ArchiveNoteButton } from "./note-forms";

export default async function EmployeeNotesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();

  const ctx = await getAccessContext();
  const canManage = ctx.permissions.has(PERMISSIONS.EMPLOYEES_MANAGE);
  const canRead = ctx.permissions.has(PERMISSIONS.EMPLOYEES_READ);
  const supabase = await getServerSupabase();

  const { data: notes } = await supabase
    .from("employee_notes")
    .select("*")
    .eq("employee_id", id)
    .order("created_at", { ascending: false });

  const rows = notes ?? [];

  // RLS already hid anything the caller may not see; with no employees.read
  // an empty list means the section itself is restricted.
  if (rows.length === 0 && !canRead) {
    return (
      <EmptyState
        title="Notes are visible to HR only"
        description="You do not have permission to read HR notes on employee profiles."
      />
    );
  }

  // Resolve author names; short id as fallback for hidden profiles.
  const authorIds = [...new Set(rows.map((n) => n.author_id))];
  const authorNames = new Map<string, string>();
  if (authorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", authorIds);
    for (const p of profiles ?? []) authorNames.set(p.id, p.full_name);
  }

  return (
    <div className="grid gap-4">
      {canManage ? (
        <div className="flex justify-end">
          <AddNoteDialog employeeId={id} />
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No notes yet"
          description={
            canManage
              ? "Add the first HR note for this employee."
              : "No notes have been recorded for this employee."
          }
        />
      ) : (
        <ul className="grid gap-3">
          {rows.map((note) => (
            <li key={note.id}>
              <Card size="sm" className={cn(note.is_archived && "opacity-60")}>
                <CardContent className="grid gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">
                      {authorNames.get(note.author_id) ?? `${note.author_id.slice(0, 8)}…`}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(note.created_at)}
                    </span>
                    {note.is_confidential ? (
                      <Badge variant="destructive">Confidential</Badge>
                    ) : null}
                    {note.is_archived ? <Badge variant="secondary">Archived</Badge> : null}
                    {note.author_id === ctx.userId && !note.is_archived ? (
                      <span className="ml-auto">
                        <ArchiveNoteButton noteId={note.id} employeeId={id} />
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{note.note}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
