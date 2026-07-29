"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { exportReportAction } from "@/domains/analytics/actions";
import { Button } from "@/components/ui/button";

/**
 * Exports the report by re-running it server-side under the caller's own row
 * level security — the rows on screen are never sent back up to be written
 * out. The export is recorded before the file is handed over, and if it cannot
 * be recorded it is not produced.
 */
export function ExportButton({
  code,
  parameters,
}: {
  code: string;
  parameters: Record<string, string>;
}) {
  const [pending, startTransition] = useTransition();

  const download = () => {
    startTransition(async () => {
      const result = await exportReportAction({
        code,
        format: "csv",
        parameters,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      const blob = new Blob([result.data.csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.data.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(
        `Exported ${result.data.rowCount} ${
          result.data.rowCount === 1 ? "row" : "rows"
        }. The export has been recorded.`,
      );
    });
  };

  return (
    <Button onClick={download} disabled={pending}>
      <Download className="mr-2 size-4" />
      {pending ? "Exporting…" : "Export CSV"}
    </Button>
  );
}
