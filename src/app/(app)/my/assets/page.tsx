import type { Metadata } from "next";
import { AlertTriangle, PackageCheck } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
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
import {
  assignmentStatusStyle,
  conditionStyle,
  daysUntil,
  formatDate,
  formatDateTime,
  plural,
} from "@/app/(app)/assets/format";
import { AcknowledgeAssignmentButton } from "@/app/(app)/assets/asset-forms";

export const metadata: Metadata = { title: "My assets" };

const DESCRIPTION =
  "The company items recorded as being in your keeping, and the ones you have already handed back.";

/**
 * What the employee holds.
 *
 * The confirmation control goes through `acknowledge_asset_assignment`, which
 * refuses anybody who is not the holder. That is the point of it: the
 * acknowledgement is the evidence that the handover actually happened, so it
 * has to be the employee's own act and nobody can record it for them.
 */
export default async function MyAssetsPage() {
  await getAccessContext();
  const supabase = await getServerSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");

  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My assets" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is nothing recorded as issued to you."
        />
      </div>
    );
  }

  const { data: assignments } = await supabase
    .from("asset_assignments")
    .select("*")
    .eq("employee_id", employeeId)
    .order("issued_on", { ascending: false })
    .limit(200);

  const assignmentRows = assignments ?? [];
  const assetIds = [...new Set(assignmentRows.map((row) => row.asset_id))];

  const { data: assets } = assetIds.length
    ? await supabase
        .from("assets")
        .select("id, asset_tag, name, make, model, serial_number, category_id")
        .in("id", assetIds)
    : {
        data: [] as {
          id: string;
          asset_tag: string;
          name: string;
          make: string | null;
          model: string | null;
          serial_number: string | null;
          category_id: string;
        }[],
      };

  const assetRows = assets ?? [];
  const assetById = new Map(assetRows.map((asset) => [asset.id, asset]));
  const categoryIds = [...new Set(assetRows.map((asset) => asset.category_id))];
  const { data: categories } = categoryIds.length
    ? await supabase
        .from("asset_categories")
        .select("id, name, requires_return")
        .in("id", categoryIds)
    : {
        data: [] as { id: string; name: string; requires_return: boolean }[],
      };
  const categoryById = new Map(
    (categories ?? []).map((category) => [category.id, category]),
  );

  const held = assignmentRows.filter((row) => row.status === "issued");
  const closed = assignmentRows.filter((row) => row.status !== "issued");
  const toConfirm = held.filter((row) => row.acknowledged_at === null);
  const overdue = held.filter((row) => {
    const days = daysUntil(row.expected_return_date);
    return days !== null && days < 0;
  });

  const labelFor = (assetId: string): string => {
    const asset = assetById.get(assetId);
    return asset ? asset.name : "An item";
  };

  return (
    <div>
      <PageHeader title="My assets" description={DESCRIPTION} />

      {toConfirm.length > 0 ? (
        <Card className="mb-6 border-sky-300 bg-sky-50 dark:border-sky-900 dark:bg-sky-950">
          <CardHeader>
            <CardTitle>
              {plural(toConfirm.length, "item")} waiting for you to confirm
            </CardTitle>
            <CardDescription>
              Confirming records that you received the item and that it is in your
              keeping — you are the person accountable for it until it is booked
              back in. It does not agree to pay for it if it is later lost or
              damaged: that is a separate decision, taken by a named person with a
              recorded reason, and you are asked for your account first. If anything
              about the item is wrong, say so in the note instead of confirming.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {overdue.length > 0 ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(overdue.length, "item")} passed the date it was due back. If you
            still need it, ask for the date to be extended rather than leaving the
            register wrong.
          </span>
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Items on issue */}
        <Card>
          <CardHeader>
            <CardTitle>In your keeping</CardTitle>
            <CardDescription>
              Everything the register says you are holding right now.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {held.length === 0 ? (
              <EmptyState
                title="Nothing on issue"
                description="No company item is currently recorded as issued to you."
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Issued</TableHead>
                        <TableHead>Due back</TableHead>
                        <TableHead>Handed over in</TableHead>
                        <TableHead>Confirmed</TableHead>
                        <TableHead className="text-right">Confirm</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {held.map((assignment) => {
                        const asset = assetById.get(assignment.asset_id);
                        const category = asset
                          ? categoryById.get(asset.category_id)
                          : undefined;
                        const days = daysUntil(assignment.expected_return_date);
                        const late = days !== null && days < 0;
                        return (
                          <TableRow
                            key={assignment.id}
                            className={late ? "bg-amber-50 dark:bg-amber-950" : undefined}
                          >
                            <TableCell className="font-medium">
                              {labelFor(assignment.asset_id)}
                              <span className="block font-mono text-xs text-muted-foreground">
                                {asset?.asset_tag ?? "—"}
                                {asset?.serial_number
                                  ? ` · ${asset.serial_number}`
                                  : ""}
                              </span>
                              {category ? (
                                <span className="block text-xs text-muted-foreground">
                                  {category.name}
                                  {category.requires_return
                                    ? " — has to come back"
                                    : " — not expected back"}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(assignment.issued_on)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {assignment.expected_return_date === null ? (
                                <span className="text-muted-foreground">
                                  No fixed date
                                </span>
                              ) : (
                                <>
                                  {formatDate(assignment.expected_return_date)}
                                  <span
                                    className={
                                      late
                                        ? "block text-xs font-medium text-amber-700 dark:text-amber-300"
                                        : "block text-xs text-muted-foreground"
                                    }
                                  >
                                    {late
                                      ? `${plural(Math.abs(days ?? 0), "day")} ago`
                                      : `in ${plural(days ?? 0, "day")}`}
                                  </span>
                                </>
                              )}
                            </TableCell>
                            <TableCell>
                              {conditionStyle(assignment.condition_on_issue).label}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {assignment.acknowledged_at ? (
                                formatDateTime(assignment.acknowledged_at)
                              ) : (
                                <span className="italic">Not yet</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {assignment.acknowledged_at ? (
                                <span className="text-xs text-muted-foreground">
                                  Confirmed
                                </span>
                              ) : (
                                <AcknowledgeAssignmentButton
                                  assignmentId={assignment.id}
                                  assetLabel={labelFor(assignment.asset_id)}
                                />
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {held.map((assignment) => {
                    const asset = assetById.get(assignment.asset_id);
                    const days = daysUntil(assignment.expected_return_date);
                    const late = days !== null && days < 0;
                    return (
                      <div key={assignment.id} className="rounded-lg border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {labelFor(assignment.asset_id)}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {asset?.asset_tag ?? "—"}
                            </p>
                          </div>
                          {assignment.acknowledged_at ? (
                            <Badge variant="secondary">Confirmed</Badge>
                          ) : (
                            <AcknowledgeAssignmentButton
                              assignmentId={assignment.id}
                              assetLabel={labelFor(assignment.asset_id)}
                            />
                          )}
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">
                          Issued {formatDate(assignment.issued_on)}
                          {assignment.expected_return_date
                            ? ` · due back ${formatDate(assignment.expected_return_date)}`
                            : " · no fixed return date"}
                        </p>
                        {late ? (
                          <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                            {plural(Math.abs(days ?? 0), "day")} past its return date
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Closed assignments */}
        {closed.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Handed back</CardTitle>
              <CardDescription>
                Items you have returned, and what the register says happened to
                them.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Back in</TableHead>
                      <TableHead>Condition</TableHead>
                      <TableHead>Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {closed.map((assignment) => {
                      const outcome = assignmentStatusStyle(assignment.status);
                      return (
                        <TableRow key={assignment.id}>
                          <TableCell className="font-medium">
                            {labelFor(assignment.asset_id)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(assignment.issued_on)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(assignment.returned_on)}
                          </TableCell>
                          <TableCell>
                            {assignment.condition_on_return
                              ? conditionStyle(assignment.condition_on_return).label
                              : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={outcome.variant}
                              className={outcome.className}
                            >
                              {outcome.label}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <PackageCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Only you can confirm an item issued to you — the database refuses anybody
          else&rsquo;s confirmation on your behalf. If something here is wrong, say so
          before confirming rather than after.
        </span>
      </p>
    </div>
  );
}
