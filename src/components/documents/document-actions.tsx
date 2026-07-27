"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Archive,
  ArchiveRestore,
  Download,
  Eye,
  FilePlus2,
  History,
} from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  addVersionAction,
  archiveDocumentAction,
  getDocumentUrlAction,
} from "@/domains/documents/actions";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FieldErrors, FormError } from "@/components/forms/form-message";
import {
  MAX_UPLOAD_BYTES,
  UPLOAD_ACCEPT,
  type DocumentVersionView,
} from "@/components/documents/types";

/** Fetch a fresh signed URL on click; URLs are never rendered into hrefs. */
function useOpenDocument() {
  const [pending, startTransition] = useTransition();
  const open = (versionId: string, action: "view" | "download") => {
    startTransition(async () => {
      const result = await getDocumentUrlAction(versionId, action);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (action === "view") {
        window.open(result.data.url, "_blank", "noopener,noreferrer");
      } else {
        const anchor = document.createElement("a");
        anchor.href = result.data.url;
        anchor.download = result.data.fileName;
        anchor.rel = "noopener";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
    });
  };
  return { pending, open };
}

export function ViewDownloadButtons({
  versionId,
  label,
}: {
  versionId: string | null;
  label: string;
}) {
  const { pending, open } = useOpenDocument();
  if (!versionId) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`View ${label}`}
        disabled={pending}
        onClick={() => open(versionId, "view")}
      >
        <Eye className="size-4" aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Download ${label}`}
        disabled={pending}
        onClick={() => open(versionId, "download")}
      >
        <Download className="size-4" aria-hidden />
      </Button>
    </>
  );
}

export function VersionsDialog({
  title,
  versions,
}: {
  title: string;
  versions: DocumentVersionView[];
}) {
  const { pending, open } = useOpenDocument();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Versions of ${title}`}
        >
          <History className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Versions</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        {versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No versions have been uploaded yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No.</TableHead>
                  <TableHead>File</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {versions.map((version) => (
                  <TableRow key={version.id}>
                    <TableCell className="font-mono text-xs">
                      v{version.versionNo}
                    </TableCell>
                    <TableCell className="max-w-48">
                      <p className="truncate text-sm">{version.fileName}</p>
                      {version.note ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {version.note}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {Math.max(1, Math.round(version.sizeBytes / 1024))} KB
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <p className="whitespace-nowrap">{version.uploadedAt}</p>
                      <p className="text-xs">{version.uploadedBy}</p>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`View version ${version.versionNo}`}
                          disabled={pending}
                          onClick={() => open(version.id, "view")}
                        >
                          <Eye className="size-4" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Download version ${version.versionNo}`}
                          disabled={pending}
                          onClick={() => open(version.id, "download")}
                        >
                          <Download className="size-4" aria-hidden />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AddVersionDialog({
  documentId,
  title,
}: {
  documentId: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [state, formAction, pending] = useActionStateShim();

  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      toast.success("New version uploaded.");
    }
  }, [state]);

  const failure = state && !state.ok ? state : undefined;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setFileError(null);
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const error = validateFileInput(event.currentTarget);
    if (error) {
      event.preventDefault();
      setFileError(error);
    } else {
      setFileError(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Add version to ${title}`}
        >
          <FilePlus2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add version</DialogTitle>
          <DialogDescription>
            Upload a newer file for “{title}”. Earlier versions stay available.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} onSubmit={onSubmit} className="grid gap-4" noValidate>
          <input type="hidden" name="document_id" value={documentId} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor={`version-file-${documentId}`}>File</Label>
            <Input
              id={`version-file-${documentId}`}
              name="file"
              type="file"
              accept={UPLOAD_ACCEPT}
              required
              onChange={(e) => setFileError(checkFileSize(e.target.files?.[0]))}
            />
            {fileError ? (
              <p className="text-sm text-destructive" role="alert">{fileError}</p>
            ) : (
              <FieldErrors errors={failure?.fieldErrors?.file} />
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`version-note-${documentId}`}>Note (optional)</Label>
            <Input
              id={`version-note-${documentId}`}
              name="note"
              maxLength={500}
              placeholder="e.g. Renewed copy"
            />
            <FieldErrors errors={failure?.fieldErrors?.note} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Uploading…" : "Upload version"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  function useActionStateShim() {
    // Local wrapper keeps the useActionState generics in one place.
    return useActionStateInternal();
  }
}

// useActionState must be called unconditionally at the top level; the shim
// above delegates here so AddVersionDialog stays readable.
import { useActionState } from "react";

function useActionStateInternal() {
  return useActionState<ActionResult | undefined, FormData>(
    addVersionAction,
    undefined,
  );
}

/** Shared client-side file guard: presence + 10 MB cap with a clear error. */
export function checkFileSize(file: File | undefined): string | null {
  if (!file) return null;
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `This file is ${mb} MB — the limit is 10 MB.`;
  }
  return null;
}

export function validateFileInput(form: HTMLFormElement): string | null {
  const input = form.elements.namedItem("file");
  const file =
    input instanceof HTMLInputElement ? input.files?.[0] : undefined;
  if (!file) return "Choose a file to upload.";
  return checkFileSize(file);
}

export function ArchiveDocumentButton({
  documentId,
  title,
  archived,
}: {
  documentId: string;
  title: string;
  archived: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const restoring = archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${restoring ? "Restore" : "Archive"} ${title}`}
        >
          {restoring ? (
            <ArchiveRestore className="size-4" aria-hidden />
          ) : (
            <Archive className="size-4" aria-hidden />
          )}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {restoring ? "Restore document?" : "Archive document?"}
          </DialogTitle>
          <DialogDescription>
            {restoring
              ? `“${title}” will return to the active document list.`
              : `“${title}” will move to the archived section. Nothing is deleted and it can be restored later.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant={restoring ? "default" : "destructive"}
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await archiveDocumentAction(documentId, restoring);
                if (result.ok) {
                  toast.success(
                    restoring ? "Document restored." : "Document archived.",
                  );
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Working…" : restoring ? "Restore" : "Archive"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
