import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import type { CalendarWorkingDayRow } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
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
  AddPublicHolidayDialog,
  ArchiveWorkingCalendarButton,
  CreateWorkingCalendarDialog,
  DeletePublicHolidayButton,
  EditWorkingCalendarDialog,
} from "./calendar-forms";

export const metadata: Metadata = { title: "Calendars & holidays" };

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Compress weekday flags into a readable summary such as "Mon–Fri". */
function summariseWorkingDays(flags: boolean[]): string {
  const runs: string[] = [];
  let start = -1;
  for (let day = 0; day <= 7; day++) {
    const working = day < 7 && flags[day];
    if (working && start === -1) start = day;
    if (!working && start !== -1) {
      const end = day - 1;
      runs.push(
        start === end
          ? WEEKDAY_LABELS[start]
          : `${WEEKDAY_LABELS[start]}–${WEEKDAY_LABELS[end]}`,
      );
      start = -1;
    }
  }
  return runs.length > 0 ? runs.join(", ") : "No working days";
}

const holidayDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default async function CalendarsPage() {
  const ctx = await requirePermission(PERMISSIONS.ORGANISATION_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.ORGANISATION_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Calendars & holidays"
          description="Working-day calendars and public holidays for the active company."
        />
        <EmptyState
          title="No company available"
          description="Create a company under Organisation → Companies before configuring calendars."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [{ data: calendars }, { data: holidays }] = await Promise.all([
    supabase
      .from("working_calendars")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
    supabase
      .from("public_holidays")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("holiday_date"),
  ]);

  const calendarList = calendars ?? [];
  const holidayList = holidays ?? [];

  const workingDayFlags = new Map<string, boolean[]>();
  for (const calendar of calendarList) {
    workingDayFlags.set(calendar.id, Array<boolean>(7).fill(false));
  }
  if (calendarList.length > 0) {
    const { data: workingDays } = await supabase
      .from("calendar_working_days")
      .select("*")
      .in(
        "calendar_id",
        calendarList.map((c) => c.id),
      );
    for (const row of (workingDays ?? []) as CalendarWorkingDayRow[]) {
      const flags = workingDayFlags.get(row.calendar_id);
      if (flags && row.weekday >= 0 && row.weekday <= 6) {
        flags[row.weekday] = row.is_working;
      }
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendars & holidays"
        description={`Working-day calendars and public holidays for ${activeCompany.name}.`}
      />

      <Card>
        <CardHeader>
          <CardTitle>Working calendars</CardTitle>
          <CardDescription>
            Which weekdays count as working days for scheduling and leave.
          </CardDescription>
          {canManage ? (
            <CardAction>
              <CreateWorkingCalendarDialog companyId={activeCompany.id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {calendarList.length === 0 ? (
            <EmptyState
              title="No working calendars yet"
              description={
                canManage
                  ? "Create a calendar to define the standard working week."
                  : "No working calendars have been configured for this company."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Working days</TableHead>
                    <TableHead>Default</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? (
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {calendarList.map((calendar) => {
                    const flags =
                      workingDayFlags.get(calendar.id) ??
                      Array<boolean>(7).fill(false);
                    return (
                      <TableRow key={calendar.id}>
                        <TableCell className="font-mono text-xs">
                          {calendar.code}
                        </TableCell>
                        <TableCell className="font-medium">
                          {calendar.name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {summariseWorkingDays(flags)}
                        </TableCell>
                        <TableCell>
                          {calendar.is_default ? (
                            <Badge variant="outline">Default</Badge>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {calendar.is_archived ? (
                            <Badge variant="secondary">Archived</Badge>
                          ) : (
                            <Badge>Active</Badge>
                          )}
                        </TableCell>
                        {canManage ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <EditWorkingCalendarDialog
                                calendar={calendar}
                                workingDays={flags}
                              />
                              <ArchiveWorkingCalendarButton
                                calendar={calendar}
                              />
                            </div>
                          </TableCell>
                        ) : null}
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
          <CardTitle>Public holidays</CardTitle>
          <CardDescription>
            Company holiday list used by leave and payroll rules. Never
            hardcoded.
          </CardDescription>
          {canManage ? (
            <CardAction>
              <AddPublicHolidayDialog companyId={activeCompany.id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {holidayList.length === 0 ? (
            <EmptyState
              title="No public holidays yet"
              description={
                canManage
                  ? "Add the company's public holidays so leave and payroll can respect them."
                  : "No public holidays have been configured for this company."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Paid</TableHead>
                    <TableHead>Recurring</TableHead>
                    {canManage ? (
                      <TableHead className="w-16 text-right">Actions</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {holidayList.map((holiday) => (
                    <TableRow key={holiday.id}>
                      <TableCell className="whitespace-nowrap">
                        {holidayDate.format(new Date(holiday.holiday_date))}
                      </TableCell>
                      <TableCell className="font-medium">
                        {holiday.name}
                      </TableCell>
                      <TableCell>
                        {holiday.is_paid ? (
                          <Badge variant="outline">Paid</Badge>
                        ) : (
                          <span className="text-muted-foreground">Unpaid</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {holiday.is_recurring_annual ? (
                          <Badge variant="outline">Annual</Badge>
                        ) : (
                          <span className="text-muted-foreground">Once</span>
                        )}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <DeletePublicHolidayButton holiday={holiday} />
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
