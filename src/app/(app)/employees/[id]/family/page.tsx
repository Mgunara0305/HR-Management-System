import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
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
import {
  BeneficiaryDialog,
  DeleteBeneficiaryButton,
  DeleteDependantButton,
  DependantDialog,
} from "./family-forms";

export default async function EmployeeFamilyPage({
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

  const [{ data: dependants }, { data: beneficiaries }] = await Promise.all([
    supabase
      .from("dependants")
      .select("*")
      .eq("employee_id", id)
      .order("date_of_birth", { ascending: true, nullsFirst: false }),
    supabase
      .from("beneficiaries")
      .select("*")
      .eq("employee_id", id)
      .order("full_name"),
  ]);

  const totalPct = (beneficiaries ?? []).reduce(
    (sum, b) => sum + (b.percentage ?? 0),
    0,
  );
  const showPercentageWarning = (beneficiaries ?? []).length > 0 && totalPct !== 100;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Dependants</CardTitle>
          {canManage ? (
            <CardAction>
              <DependantDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(dependants ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No dependants recorded.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Relationship</TableHead>
                    <TableHead>Date of birth</TableHead>
                    <TableHead>Medical aid</TableHead>
                    {canManage ? <TableHead className="w-24 text-right">Actions</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(dependants ?? []).map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-medium">{d.full_name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {humanise(d.relationship)}
                      </TableCell>
                      <TableCell>{formatDate(d.date_of_birth)}</TableCell>
                      <TableCell>
                        {d.is_medical_aid_dependant ? (
                          <Badge variant="secondary">Medical aid</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <DependantDialog employeeId={id} dependant={d} />
                            <DeleteDependantButton
                              dependantId={d.id}
                              employeeId={id}
                              name={d.full_name}
                            />
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Beneficiaries</CardTitle>
          {canManage ? (
            <CardAction>
              <BeneficiaryDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-4">
          {showPercentageWarning ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-amber-400/60 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/40"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
              <span>
                Beneficiary percentages total {totalPct}% — they should sum to 100%.
              </span>
            </div>
          ) : null}

          {(beneficiaries ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No beneficiaries recorded.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Relationship</TableHead>
                    <TableHead>Date of birth</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Benefit</TableHead>
                    <TableHead className="text-right">%</TableHead>
                    {canManage ? <TableHead className="w-24 text-right">Actions</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(beneficiaries ?? []).map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-medium">{b.full_name}</TableCell>
                      <TableCell className="text-muted-foreground">{b.relationship}</TableCell>
                      <TableCell>{formatDate(b.date_of_birth)}</TableCell>
                      <TableCell className="text-muted-foreground">{b.phone ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {humanise(b.benefit_type)}
                      </TableCell>
                      <TableCell className="text-right">
                        {b.percentage != null ? `${b.percentage}%` : "—"}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <BeneficiaryDialog employeeId={id} beneficiary={b} />
                            <DeleteBeneficiaryButton
                              beneficiaryId={b.id}
                              employeeId={id}
                              name={b.full_name}
                            />
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
