"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import {
  exportAttendanceSummaryCsvAction,
  exportLeaveBalancesCsvAction,
  exportLeaveLedgerCsvAction,
  exportLeaveLiabilityCsvAction,
  exportOvertimeCsvAction,
  exportToilCsvAction,
  type TimeReportCsv,
} from "@/domains/reports/time-actions";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";

export type TimeReportKey =
  | "balances"
  | "ledger"
  | "liability"
  | "attendance"
  | "overtime"
  | "toil";

const ACTIONS: Record<
  TimeReportKey,
  (filters: Record<string, string>) => Promise<ActionResult<TimeReportCsv>>
> = {
  balances: exportLeaveBalancesCsvAction,
  ledger: exportLeaveLedgerCsvAction,
  liability: () => exportLeaveLiabilityCsvAction(),
  attendance: exportAttendanceSummaryCsvAction,
  overtime: exportOvertimeCsvAction,
  toil: () => exportToilCsvAction(),
};

/**
 * Runs the server-side CSV export for the active report tab (the query is
 * re-run and audited server-side under RLS) and hands the result to the
 * browser as a file download. Rendered only for callers holding the matching
 * export permission.
 */
export function ExportReportButton({
  report,
  filters,
}: {
  report: TimeReportKey;
  filters: Record<string, string>;
}) {
  const [pending, startTransition] = useTransition();

  const download = () => {
    startTransition(async () => {
      const result = await ACTIONS[report](filters);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const blob = new Blob([result.data.csv], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.data.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${result.data.rowCount} row${
          result.data.rowCount === 1 ? "" : "s"
        }.`,
      );
    });
  };

  return (
    <Button variant="outline" disabled={pending} onClick={download}>
      <Download className="size-4" aria-hidden />
      {pending ? "Exporting…" : "Export CSV"}
    </Button>
  );
}
