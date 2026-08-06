"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { AlertTriangle, Check, CheckCircle2, Download } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  commitImportAction,
  createImportJobAction,
  updateMappingAction,
  validateImportAction,
} from "@/domains/imports/actions";
import {
  IMPORT_KINDS,
  IMPORT_TEMPLATES,
  type ImportKind,
  type ImportTotals,
  type TemplateField,
} from "@/domains/imports/templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
import { DownloadErrorsButton } from "../job-actions";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/* ------------------------------- stepper --------------------------------- */

export function ImportStepper({
  current,
  jobId,
  maxStep,
}: {
  current: number;
  jobId: string | null;
  /** Highest step reachable for this job's state. */
  maxStep: number;
}) {
  const steps = ["Upload", "Map columns", "Validate", "Commit"];
  return (
    <ol className="grid gap-1 sm:grid-cols-4" aria-label="Import steps">
      {steps.map((label, i) => {
        const n = i + 1;
        const active = n === current;
        const done = n < current;
        const reachable = jobId ? n >= 2 && n <= maxStep : n === 1;
        const body = (
          <span
            className={cn(
              "flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs",
              active && "border-primary bg-primary/10 font-medium text-primary",
              !active && "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px]",
                active && "border-primary",
                done && "border-[var(--status-good)] bg-[var(--status-good)] text-white",
              )}
            >
              {done ? <Check className="size-3" aria-hidden /> : n}
            </span>
            {label}
          </span>
        );
        return (
          <li key={label}>
            {reachable && !active ? (
              <Link
                href={
                  jobId
                    ? `/employees/imports/new?job=${jobId}&step=${n}`
                    : "/employees/imports/new"
                }
              >
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------ step 1: upload --------------------------- */

export function StepUpload({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<ImportKind>("employees");
  const [state, formAction, pending] = useActionState<
    ActionResult<{ jobId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createImportJobAction(prev, formData);
    if (result.ok) {
      toast.success("File uploaded and parsed.");
      router.push(`/employees/imports/new?job=${result.data.jobId}&step=2`);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const template = IMPORT_TEMPLATES[kind];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload a file</CardTitle>
        <CardDescription>
          CSV or Excel (.xlsx / .xls), up to 2,000 rows. The first row must
          contain column headers; the file is parsed on the server.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="f-kind">What does the file contain?</Label>
              <select
                id="f-kind"
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as ImportKind)}
                className={selectClass}
              >
                {IMPORT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {IMPORT_TEMPLATES[k].label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{template.description}</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="f-file">File</Label>
              <Input id="f-file" name="file" type="file" accept=".csv,.xlsx,.xls" required />
              <FieldErrors errors={failure?.fieldErrors?.file} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Uploading…" : "Upload & continue"}
            </Button>
            <Button asChild variant="outline">
              <a href={`/employees/imports/templates/${kind}`} download>
                <Download className="size-4" aria-hidden />
                Download {template.label.toLowerCase()} template
              </a>
            </Button>
          </div>

          <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Expected columns</p>
            <p className="mt-1">
              {template.fields
                .map((f) => (f.required ? `${f.key} (required)` : f.key))
                .join(", ")}
            </p>
            <p className="mt-1">
              Dates may be YYYY-MM-DD or DD/MM/YYYY. Extra columns are ignored;
              differently named columns can be mapped in the next step.
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* --------------------------- step 2: map columns ------------------------- */

export function StepMapColumns({
  jobId,
  fields,
  headers,
  samples,
  mapping,
}: {
  jobId: string;
  fields: TemplateField[];
  headers: string[];
  samples: Record<string, string[]>;
  mapping: Record<string, string>;
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Record<string, string>>(mapping);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await updateMappingAction(prev, formData);
    if (result.ok) {
      toast.success("Column mapping saved.");
      router.push(`/employees/imports/new?job=${jobId}&step=3`);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Map columns</CardTitle>
        <CardDescription>
          Match each template field to a column from your file. Exact header
          matches were mapped automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="job_id" value={jobId} />
          <FormError message={failure?.message} />

          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Template field</TableHead>
                  <TableHead>Required</TableHead>
                  <TableHead className="min-w-[200px]">Source column</TableHead>
                  <TableHead className="min-w-[220px]">Sample values</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fields.map((field) => {
                  const selected = chosen[field.key] ?? "";
                  const sampleValues = selected ? (samples[selected] ?? []) : [];
                  return (
                    <TableRow key={field.key}>
                      <TableCell className="font-mono text-xs">
                        {field.key}
                        <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                          {field.hint}
                        </p>
                      </TableCell>
                      <TableCell>
                        {field.required ? (
                          <Badge variant="destructive">required</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">optional</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <select
                          name={`map_${field.key}`}
                          aria-label={`Source column for ${field.key}`}
                          value={selected}
                          onChange={(e) =>
                            setChosen((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className={selectClass}
                        >
                          <option value="">— not imported —</option>
                          {headers.map((header) => (
                            <option key={header} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                        <FieldErrors errors={failure?.fieldErrors?.[`map_${field.key}`]} />
                      </TableCell>
                      <TableCell className="max-w-[280px] truncate text-xs text-muted-foreground">
                        {sampleValues.length > 0 ? sampleValues.join(", ") : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save mapping & continue"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* ---------------------------- step 3: validate --------------------------- */

export function StepValidate({
  jobId,
  status,
  fileName,
  totals,
  invalidRows,
}: {
  jobId: string;
  status: string;
  fileName: string;
  totals: ImportTotals;
  invalidRows: { row_no: number; errors: string[] }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hasRun = ["validated", "failed"].includes(status);
  const canCommit = status === "validated" && totals.invalid === 0 && totals.valid > 0;

  const runValidation = () =>
    startTransition(async () => {
      const result = await validateImportAction(jobId);
      if (result.ok) {
        const { valid, invalid } = result.data;
        if (invalid === 0) toast.success(`Validation passed — ${valid} valid rows.`);
        else toast.warning(`Validation found ${invalid} invalid row${invalid === 1 ? "" : "s"}.`);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Validate</CardTitle>
        <CardDescription>
          Every row is checked against the rules for this import kind. Files
          with invalid rows never commit — fix the source file and upload it
          again, or re-run after correcting the data.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {status === "failed" ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            <p>
              The last commit stopped on a failing row. Rows already imported
              are kept and will be skipped — re-run validation, then commit
              again.
            </p>
          </div>
        ) : null}

        {hasRun ? (
          <div className="grid gap-2 sm:grid-cols-4">
            <SummaryCard label="Rows" value={totals.rows} />
            <SummaryCard label="Valid" value={totals.valid} tone="ok" />
            <SummaryCard label="Invalid" value={totals.invalid} tone={totals.invalid > 0 ? "bad" : undefined} />
            <SummaryCard label="Already imported" value={totals.imported} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Validation has not run yet for the current mapping.
          </p>
        )}

        {hasRun && totals.invalid > 0 ? (
          <div className="rounded-lg border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
              <p className="text-sm font-medium">
                Invalid rows{" "}
                <span className="text-muted-foreground">
                  (showing {Math.min(20, invalidRows.length)} of {totals.invalid})
                </span>
              </p>
              <DownloadErrorsButton
                jobId={jobId}
                fileName={`${fileName.replace(/\.[^.]+$/, "")}-errors.csv`}
              />
            </div>
            <ul className="max-h-80 divide-y overflow-y-auto text-sm">
              {invalidRows.map((row) => (
                <li key={row.row_no} className="grid gap-1 px-3 py-2">
                  <span className="font-medium">Row {row.row_no}</span>
                  {row.errors.map((message, i) => (
                    <span key={i} className="text-destructive">
                      {message}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button onClick={runValidation} disabled={pending} variant={hasRun ? "secondary" : "default"}>
            {pending ? "Validating…" : hasRun ? "Re-run validation" : "Run validation"}
          </Button>
          {canCommit ? (
            <Button asChild>
              <Link href={`/employees/imports/new?job=${jobId}&step=4`}>
                Continue to commit
              </Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "ok" | "bad";
}) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-xl font-semibold tabular-nums",
          tone === "ok" && "text-emerald-600",
          tone === "bad" && "text-destructive",
        )}
      >
        {value}
      </p>
    </div>
  );
}

/* ----------------------------- step 4: commit ---------------------------- */

export function StepCommit({
  jobId,
  status,
  kind,
  totals,
  companyName,
}: {
  jobId: string;
  status: string;
  kind: ImportKind;
  totals: ImportTotals;
  companyName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [importedNow, setImportedNow] = useState<number | null>(null);
  const kindLabel = IMPORT_TEMPLATES[kind].label.toLowerCase();

  if (status === "imported" || importedNow !== null) {
    const count = importedNow ?? totals.imported;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
            Import complete
          </CardTitle>
          <CardDescription>
            {count} {kindLabel} row{count === 1 ? "" : "s"} imported into {companyName}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/employees">Go to employees</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/employees/imports">Back to imports</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (status !== "validated" || totals.invalid > 0 || totals.valid === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Not ready to commit</CardTitle>
          <CardDescription>
            {totals.invalid > 0
              ? `${totals.invalid} row${totals.invalid === 1 ? "" : "s"} are still invalid. Fix the source file and upload it again — files with invalid rows never import.`
              : "Run validation first — imports commit only from a clean validated state."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary">
            <Link href={`/employees/imports/new?job=${jobId}&step=3`}>
              Back to validation
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Commit the import</CardTitle>
        <CardDescription>
          {totals.valid} valid row{totals.valid === 1 ? "" : "s"} will be imported
          into {companyName}
          {totals.imported > 0
            ? `; ${totals.imported} row${totals.imported === 1 ? "" : "s"} from an earlier run are already imported and will be skipped`
            : ""}
          .{" "}
          {kind === "employees"
            ? "Each row becomes an active employee with an allocated number and a hire history entry."
            : `Each row is attached to its employee as a ${kindLabel.replace(/s$/, "")} record.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>Commit import</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                Import {totals.valid} row{totals.valid === 1 ? "" : "s"}?
              </DialogTitle>
              <DialogDescription>
                {kind === "employees"
                  ? `${totals.valid} employee record${totals.valid === 1 ? "" : "s"} will be created and finalised in ${companyName}. Employee numbers are allocated permanently — this cannot be undone from here.`
                  : `${totals.valid} ${kindLabel} row${totals.valid === 1 ? "" : "s"} will be added to existing employees in ${companyName}.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await commitImportAction(jobId);
                    if (result.ok) {
                      setImportedNow(result.data.imported);
                      setOpen(false);
                      toast.success(
                        `Imported ${result.data.imported} row${result.data.imported === 1 ? "" : "s"}.`,
                      );
                      router.refresh();
                    } else {
                      setOpen(false);
                      toast.error(result.message);
                      router.refresh();
                    }
                  })
                }
              >
                {pending ? "Importing…" : "Confirm & import"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
