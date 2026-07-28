"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, FilePlus2, Plus, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";

import {
  approvePolicyVersionAction,
  archivePolicyAction,
  publishPolicyVersionAction,
  savePolicyAction,
  savePolicyVersionAction,
} from "@/domains/policies/actions";
import {
  POLICY_CATEGORY_OPTIONS,
  formatDate,
  plural,
  todayIso,
} from "@/domains/policies/format";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface EmployeeOption {
  id: string;
  label: string;
}

export interface PolicyFormValues {
  id: string;
  companyId: string | null;
  code: string;
  title: string;
  category: string;
  description: string | null;
  ownerEmployeeId: string | null;
  reviewCycleMonths: number | null;
}

export interface VersionFormValues {
  id: string;
  policyId: string;
  versionNumber: number;
  body: string | null;
  summaryOfChanges: string | null;
  effectiveFrom: string;
  requiresAcknowledgement: boolean;
  acknowledgementDueDays: number;
}

/** Shared field set for the policy wrapper — the thing versions hang off. */
function PolicyFields({
  policy,
  employees,
  field,
}: {
  policy?: PolicyFormValues;
  employees: EmployeeOption[];
  field: (name: string) => string[] | undefined;
}) {
  const prefix = policy ? `policy-${policy.id}` : "policy-new";
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-code`}>Code</Label>
          <Input
            id={`${prefix}-code`}
            name="code"
            required
            minLength={2}
            maxLength={30}
            defaultValue={policy?.code ?? ""}
            placeholder="CONDUCT"
          />
          <FieldErrors errors={field("code")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-category`}>Category</Label>
          <select
            id={`${prefix}-category`}
            name="category"
            defaultValue={policy?.category ?? "general"}
            className={SELECT_CLASS}
          >
            {POLICY_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={field("category")} />
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-title`}>Title</Label>
        <Input
          id={`${prefix}-title`}
          name="title"
          required
          minLength={3}
          maxLength={200}
          defaultValue={policy?.title ?? ""}
          placeholder="Code of conduct"
        />
        <FieldErrors errors={field("title")} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-description`}>Description (optional)</Label>
        <Textarea
          id={`${prefix}-description`}
          name="description"
          rows={2}
          maxLength={1000}
          defaultValue={policy?.description ?? ""}
          placeholder="What this policy covers, in a sentence."
        />
        <FieldErrors errors={field("description")} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-owner`}>Owner (optional)</Label>
          <select
            id={`${prefix}-owner`}
            name="owner_employee_id"
            defaultValue={policy?.ownerEmployeeId ?? ""}
            className={SELECT_CLASS}
          >
            <option value="">No owner recorded</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={field("owner_employee_id")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-review`}>Review every (months, optional)</Label>
          <Input
            id={`${prefix}-review`}
            name="review_cycle_months"
            type="number"
            min={1}
            max={120}
            defaultValue={policy?.reviewCycleMonths ?? ""}
          />
          <FieldErrors errors={field("review_cycle_months")} />
        </div>
      </div>
    </>
  );
}

/** Create a policy. It has no text until a version is written and published. */
export function NewPolicyDialog({
  companyId,
  employees,
}: {
  companyId: string;
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ policyId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await savePolicyAction(prev, formData);
    if (result.ok) {
      toast.success("Policy created. Write its first version next.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          New policy
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New policy</DialogTitle>
          <DialogDescription>
            A policy is a wrapper. What people are held to is the version
            underneath it, and a version only binds anyone once it has been
            approved and published.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />
          <PolicyFields employees={employees} field={field} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create policy"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edit the wrapper. Published text is untouched by anything on this form. */
export function EditPolicyDialog({
  policy,
  employees,
}: {
  policy: PolicyFormValues;
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ policyId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await savePolicyAction(prev, formData);
    if (result.ok) {
      toast.success("Policy updated.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit policy</DialogTitle>
          <DialogDescription>
            The title, category and owner belong to the policy rather than to
            any one version, so changing them here does not alter published
            text.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="policy_id" value={policy.id} />
          <input type="hidden" name="company_id" value={policy.companyId ?? ""} />
          <PolicyFields policy={policy} employees={employees} field={field} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save policy"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Shared field set for a version's text and its acknowledgement terms. */
function VersionFields({
  idPrefix,
  version,
  defaultBody,
  field,
}: {
  idPrefix: string;
  version?: VersionFormValues;
  defaultBody?: string | null;
  field: (name: string) => string[] | undefined;
}) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-body`}>Policy text</Label>
        <Textarea
          id={`${idPrefix}-body`}
          name="body"
          rows={10}
          required
          minLength={10}
          maxLength={200_000}
          defaultValue={version?.body ?? defaultBody ?? ""}
        />
        <p className="text-xs text-muted-foreground">
          This is the wording an acknowledgement will point at. Once the version
          is published it cannot be edited.
        </p>
        <FieldErrors errors={field("body")} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-summary`}>
          What changed (optional)
        </Label>
        <Textarea
          id={`${idPrefix}-summary`}
          name="summary_of_changes"
          rows={2}
          maxLength={2000}
          defaultValue={version?.summaryOfChanges ?? ""}
          placeholder="A short note so people can see what is different."
        />
        <FieldErrors errors={field("summary_of_changes")} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${idPrefix}-effective`}>Effective from</Label>
          <Input
            id={`${idPrefix}-effective`}
            name="effective_from"
            type="date"
            required
            defaultValue={version?.effectiveFrom ?? todayIso()}
          />
          <FieldErrors errors={field("effective_from")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${idPrefix}-due`}>
            Acknowledge within (days)
          </Label>
          <Input
            id={`${idPrefix}-due`}
            name="acknowledgement_due_days"
            type="number"
            min={0}
            max={365}
            defaultValue={version?.acknowledgementDueDays ?? 14}
          />
          <FieldErrors errors={field("acknowledgement_due_days")} />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id={`${idPrefix}-requires-ack`}
          name="requires_acknowledgement"
          defaultChecked={version?.requiresAcknowledgement ?? true}
        />
        <Label htmlFor={`${idPrefix}-requires-ack`} className="font-normal">
          Ask everyone it applies to acknowledge it
        </Label>
      </div>
    </>
  );
}

/**
 * Start a new version. The previous text is offered as a starting point so a
 * change can be made against what is currently in force rather than from a
 * blank page.
 */
export function NewVersionDialog({
  policyId,
  policyTitle,
  nextVersionNumber,
  currentBody,
}: {
  policyId: string;
  policyTitle: string;
  nextVersionNumber: number;
  currentBody: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ versionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await savePolicyVersionAction(prev, formData);
    if (result.ok) {
      toast.success("Draft version saved. It has to be approved before it can be published.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <FilePlus2 className="size-3" aria-hidden />
          New version
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {policyTitle} — version {nextVersionNumber}
          </DialogTitle>
          <DialogDescription>
            A new version starts as a draft and is not visible to anyone outside
            the policy team. Publishing it supersedes the version currently in
            force and asks the people it applies to to acknowledge it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="policy_id" value={policyId} />
          <VersionFields
            idPrefix={`new-version-${policyId}`}
            defaultBody={currentBody}
            field={field}
          />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save draft"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edit a draft version. Only ever offered while the version is a draft. */
export function EditVersionDialog({ version }: { version: VersionFormValues }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ versionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await savePolicyVersionAction(prev, formData);
    if (result.ok) {
      toast.success("Draft updated.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Edit draft
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit version {version.versionNumber}</DialogTitle>
          <DialogDescription>
            Approving this version records who confirmed the text. Editing it
            afterwards is still possible while it is a draft — but once it is
            published the wording is fixed.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="version_id" value={version.id} />
          <input type="hidden" name="policy_id" value={version.policyId} />
          <VersionFields
            idPrefix={`edit-version-${version.id}`}
            version={version}
            field={field}
          />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save draft"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Approve a draft. `publish_policy_version` refuses to publish a version that
 * nobody has approved, so this is the second pair of eyes on the text.
 */
export function ApproveVersionButton({ versionId }: { versionId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await approvePolicyVersionAction(versionId);
          if (result.ok) {
            toast.success("Version approved. It can now be published.");
            router.refresh();
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      <CheckCircle2 className="size-3" aria-hidden />
      {pending ? "Working…" : "Approve"}
    </Button>
  );
}

/** Publish an approved draft, with the consequences spelled out first. */
export function PublishVersionButton({
  versionId,
  policyTitle,
  versionNumber,
  effectiveFrom,
  requiresAcknowledgement,
  supersedesVersion,
}: {
  versionId: string;
  policyTitle: string;
  versionNumber: number;
  effectiveFrom: string;
  requiresAcknowledgement: boolean;
  supersedesVersion: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs">
          <Send className="size-3" aria-hidden />
          Publish
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Publish {policyTitle} version {versionNumber}?
          </DialogTitle>
          <DialogDescription>
            From {formatDate(effectiveFrom)} this is the version in force. The
            text becomes fixed and cannot be edited afterwards — a change means
            a new version.
            {supersedesVersion !== null
              ? ` Version ${supersedesVersion} is superseded and its effective period closes the day before.`
              : ""}
            {requiresAcknowledgement
              ? " Everyone it applies to is asked to read and acknowledge it."
              : " No acknowledgement is asked for."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await publishPolicyVersionAction(versionId);
                if (result.ok) {
                  toast.success(
                    result.data.notified > 0
                      ? `Published. ${plural(result.data.notified, "person")} asked to acknowledge it.`
                      : "Published.",
                  );
                  setOpen(false);
                  router.refresh();
                } else {
                  // Verbatim: the database refuses, for example, a version
                  // nobody has approved.
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Publishing…" : "Publish version"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Take a policy out of the library, or put it back. Versions and the
 * acknowledgements against them are untouched.
 */
export function ArchivePolicyButton({
  policyId,
  archived,
}: {
  policyId: string;
  archived: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await archivePolicyAction(policyId, !archived);
          if (result.ok) {
            toast.success(archived ? "Policy restored." : "Policy archived.");
            router.refresh();
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      {archived ? (
        <Undo2 className="size-3" aria-hidden />
      ) : (
        <Archive className="size-3" aria-hidden />
      )}
      {pending ? "Working…" : archived ? "Restore" : "Archive"}
    </Button>
  );
}
