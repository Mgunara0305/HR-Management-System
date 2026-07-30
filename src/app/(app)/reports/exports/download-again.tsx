"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { getExportDownloadAction } from "@/domains/analytics/export-actions";
import { Button } from "@/components/ui/button";

/**
 * Fetches a fresh link for an export.
 *
 * The link is minted per click and lasts a minute; nothing durable is stored
 * in the page. Storing a long-lived URL would make the link, rather than the
 * permission, the thing that grants access — and links get forwarded, pasted
 * into tickets and left in inboxes long after somebody's access is revoked.
 *
 * Each fetch is recorded, so the log distinguishes an export that was produced
 * from one that was actually taken.
 */
export function DownloadAgain({
  jobId,
  downloadCount,
}: {
  jobId: string;
  downloadCount: number;
}) {
  const [pending, startTransition] = useTransition();

  const download = () => {
    startTransition(async () => {
      const result = await getExportDownloadAction({ jobId });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      window.location.href = result.data.downloadUrl;
    });
  };

  return (
    <Button size="sm" variant="outline" onClick={download} disabled={pending}>
      <Download className="mr-2 size-3.5" aria-hidden />
      {pending ? "Preparing…" : downloadCount > 0 ? "Again" : "Download"}
    </Button>
  );
}
