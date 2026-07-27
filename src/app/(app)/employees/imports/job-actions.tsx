"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Download, XCircle } from "lucide-react";
import { toast } from "sonner";

import {
  cancelImportJobAction,
  errorFileAction,
} from "@/domains/imports/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Trigger a browser download of CSV text via a Blob object URL. */
function downloadCsv(csv: string, fileName: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function DownloadErrorsButton({
  jobId,
  fileName,
  size = "sm",
}: {
  jobId: string;
  fileName: string;
  size?: "sm" | "default";
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size={size}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await errorFileAction(jobId);
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          downloadCsv(result.data.csv, fileName);
        })
      }
    >
      <Download className="size-4" aria-hidden />
      {pending ? "Preparing…" : "Download errors"}
    </Button>
  );
}

export function CancelJobButton({
  jobId,
  fileName,
}: {
  jobId: string;
  fileName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Cancel import of ${fileName}`}>
          <XCircle className="size-4" aria-hidden />
          Cancel
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this import?</DialogTitle>
          <DialogDescription>
            {fileName} will be marked cancelled and cannot be resumed. Nothing
            that was already imported is removed. You can upload the file again
            at any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep import
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await cancelImportJobAction(jobId);
                if (result.ok) {
                  toast.success("Import cancelled.");
                  setOpen(false);
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Cancelling…" : "Cancel import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
