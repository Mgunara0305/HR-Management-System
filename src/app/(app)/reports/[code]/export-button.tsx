"use client";

import { useState, useTransition } from "react";
import { Download, FileSpreadsheet, FileText, Printer, Table } from "lucide-react";
import { toast } from "sonner";

import { exportReportAction } from "@/domains/analytics/export-actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Exports the report by re-running it server-side under the caller's own row
 * level security — the rows on screen are never sent back up to be written
 * out, so an export cannot contain anything the exporter could not already
 * read.
 *
 * The file itself never passes through this component. The action stores it in
 * a private bucket and returns a link that lasts a minute; the browser follows
 * the link. That keeps one rule true everywhere: the artefact is reached by
 * permission, not by holding a copy of the bytes.
 */

const FORMATS = [
  {
    key: "csv" as const,
    label: "CSV",
    hint: "For loading into another system",
    icon: Table,
  },
  {
    key: "xlsx" as const,
    label: "Excel",
    hint: "Keeps numbers and dates as numbers and dates",
    icon: FileSpreadsheet,
  },
  {
    key: "pdf" as const,
    label: "PDF",
    hint: "For printing, signing and filing",
    icon: FileText,
  },
];

export function ExportButton({
  code,
  parameters,
}: {
  code: string;
  parameters: Record<string, string>;
}) {
  const [pending, startTransition] = useTransition();
  const [busyFormat, setBusyFormat] = useState<string | null>(null);

  const download = (format: "csv" | "xlsx" | "pdf") => {
    setBusyFormat(format);
    startTransition(async () => {
      const result = await exportReportAction({ code, format, parameters });
      setBusyFormat(null);

      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      // Too large to build in the request. The worker takes it from here and
      // the notification carries the link.
      if (result.data.status === "queued") {
        toast.info(result.data.message ?? "Your export is being prepared.", {
          duration: 8000,
        });
        return;
      }

      if (result.data.downloadUrl) {
        // Navigating rather than fetching: the signed URL carries a
        // Content-Disposition, so the browser saves it without the file ever
        // being held in this page's memory.
        window.location.href = result.data.downloadUrl;
      }

      const rows = result.data.rowCount ?? 0;
      toast.success(
        `Exported ${rows.toLocaleString()} ${rows === 1 ? "row" : "rows"}. ` +
          "The export has been recorded and the file is deleted after a day.",
      );
    });
  };

  const print = () => {
    const query = new URLSearchParams(parameters).toString();
    window.open(`/reports/${code}/print${query ? `?${query}` : ""}`, "_blank");
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button disabled={pending}>
          <Download className="mr-2 size-4" />
          {pending ? `Preparing ${busyFormat?.toUpperCase()}…` : "Export"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Download</DropdownMenuLabel>
        {FORMATS.map(({ key, label, hint, icon: Icon }) => (
          <DropdownMenuItem
            key={key}
            onSelect={() => download(key)}
            disabled={pending}
            className="flex-col items-start gap-0.5"
          >
            <span className="flex items-center gap-2 font-medium">
              <Icon className="size-4" aria-hidden />
              {label}
            </span>
            <span className="text-muted-foreground pl-6 text-xs">{hint}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={print} className="flex-col items-start gap-0.5">
          <span className="flex items-center gap-2 font-medium">
            <Printer className="size-4" aria-hidden />
            Print
          </span>
          <span className="text-muted-foreground pl-6 text-xs">
            Opens a printable page in a new tab
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
