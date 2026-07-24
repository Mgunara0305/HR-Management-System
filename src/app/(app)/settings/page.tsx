import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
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
import { CreateSettingDialog } from "./setting-forms";

export const metadata: Metadata = { title: "Settings" };

function renderValue(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export default async function SettingsPage() {
  const ctx = await requirePermission(PERMISSIONS.SETTINGS_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.SETTINGS_MANAGE);
  const supabase = await getServerSupabase();

  const [{ data: settings }, { data: jobs }] = await Promise.all([
    supabase
      .from("system_settings")
      .select("*")
      .order("category")
      .order("key")
      .order("effective_from", { ascending: false }),
    supabase
      .from("scheduled_jobs")
      .select("*")
      .order("key"),
  ]);

  const companyNames = new Map(ctx.companies.map((c) => [c.id, c.name]));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="System settings"
        description="Effective-dated configuration for the group and each company. Statutory and policy values live here, never in code."
      >
        {canManage ? (
          <CreateSettingDialog
            companies={ctx.companies.map((c) => ({ id: c.id, name: c.name }))}
          />
        ) : null}
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configuration values</CardTitle>
          <CardDescription>
            The value in effect is the newest row whose effective period covers
            today; company values override group values.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!settings || settings.length === 0 ? (
            <EmptyState
              title="No settings recorded yet"
              description={
                canManage
                  ? "Add the first configuration value, for example general/date_format."
                  : "No configuration values are visible to your account."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Scope</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Key</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead>Effective</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {settings.map((setting) => {
                    const active =
                      setting.effective_from <= today &&
                      (!setting.effective_to || setting.effective_to >= today);
                    return (
                      <TableRow key={setting.id}>
                        <TableCell>
                          {setting.company_id
                            ? companyNames.get(setting.company_id) ?? "Company"
                            : "Group"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {setting.category}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {setting.key}
                        </TableCell>
                        <TableCell className="max-w-64 truncate">
                          {renderValue(setting.value)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {setting.effective_from}
                          {setting.effective_to ? ` → ${setting.effective_to}` : " →"}
                        </TableCell>
                        <TableCell>
                          {active ? (
                            <Badge>In effect</Badge>
                          ) : (
                            <Badge variant="secondary">
                              {setting.effective_from > today ? "Scheduled" : "Superseded"}
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scheduled jobs</CardTitle>
          <CardDescription>
            Background jobs registered in the job ledger. Runs are recorded for
            idempotency; jobs arrive with their phases (leave accrual in Phase 3).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!jobs || jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No scheduled jobs are registered yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Schedule</TableHead>
                  <TableHead>Enabled</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="font-mono text-xs">{job.key}</TableCell>
                    <TableCell>{job.name}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {job.schedule}
                    </TableCell>
                    <TableCell>
                      {job.is_enabled ? (
                        <Badge>Enabled</Badge>
                      ) : (
                        <Badge variant="secondary">Disabled</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
