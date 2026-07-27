"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { exportTeamCsvAction } from "@/domains/employees/team-actions";
import { Button } from "@/components/ui/button";

/**
 * Runs the server-side CSV export (report set re-derived and audited there)
 * and hands the result to the browser as a file download.
 */
export function ExportTeamButton() {
  const [pending, startTransition] = useTransition();

  const download = () => {
    startTransition(async () => {
      const result = await exportTeamCsvAction();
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
        `Exported ${result.data.rowCount} team member${
          result.data.rowCount === 1 ? "" : "s"
        }.`,
      );
    });
  };

  return (
    <Button variant="outline" disabled={pending} onClick={download}>
      <Download className="size-4" aria-hidden />
      {pending ? "Exporting…" : "Export team (CSV)"}
    </Button>
  );
}
