"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import {
  exportBankFileAction,
  generateBankBatchAction,
  generateJournalAction,
  generatePayslipsAction,
  publishPayslipsAction,
} from "@/domains/payroll/actions";
import { Button } from "@/components/ui/button";
import { plural } from "../format";

export function GeneratePayslipsButton({ runId }: { runId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await generatePayslipsAction(runId);
          if (result.ok) {
            toast.success(`${plural(result.data.count, "payslip")} generated.`);
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      {pending ? "Generating…" : "Generate payslips"}
    </Button>
  );
}

export function PublishPayslipsButton({
  runId,
  disabled,
}: {
  runId: string;
  disabled?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending || disabled}
      onClick={() =>
        startTransition(async () => {
          const result = await publishPayslipsAction(runId);
          if (result.ok) {
            toast.success(
              `${plural(result.data.count, "payslip")} published to employees.`,
            );
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      {pending ? "Publishing…" : "Publish payslips"}
    </Button>
  );
}

export function GenerateBankBatchButton({
  runId,
  regenerate,
}: {
  runId: string;
  regenerate?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await generateBankBatchAction(runId);
          if (result.ok) {
            toast.success("Bank payment batch generated.");
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      {pending
        ? "Generating…"
        : regenerate
          ? "Regenerate bank file"
          : "Generate bank file"}
    </Button>
  );
}

/**
 * Downloads the bank CSV produced server-side. Rendered only for holders of
 * payroll.export — the file is the one place full account numbers appear, and
 * every export is audited with its row count.
 */
export function DownloadBankFileButton({ batchId }: { batchId: string }) {
  const [pending, startTransition] = useTransition();

  const download = () => {
    startTransition(async () => {
      const result = await exportBankFileAction(batchId);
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
      toast.success("Bank file downloaded.");
    });
  };

  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={download}>
      <Download className="size-4" aria-hidden />
      {pending ? "Exporting…" : "Download CSV"}
    </Button>
  );
}

export function GenerateJournalButton({
  runId,
  regenerate,
}: {
  runId: string;
  regenerate?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await generateJournalAction(runId);
          if (result.ok) {
            toast.success("Accounting journal generated.");
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      {pending
        ? "Generating…"
        : regenerate
          ? "Regenerate journal"
          : "Generate journal"}
    </Button>
  );
}
