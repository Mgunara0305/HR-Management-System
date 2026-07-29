"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListChecks, Plus } from "lucide-react";
import { toast } from "sonner";

import {
  addClearanceItemAction,
  approveSettlementAction,
  completeOffboardingAction,
  generateClearanceAction,
  recordExitInterviewAction,
  setClearanceItemAction,
} from "@/domains/offboarding/actions";
import {
  CLEARANCE_AREAS,
  EXIT_REASON_OPTIONS,
  WAIVER_REASON_MIN,
  employmentStatusFromReason,
  plural,
  reasonLabel,
  todayIso,
} from "@/domains/offboarding/format";
import type { ActionResult } from "@/lib/errors";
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
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface EmployeeOption {
  id: string;
  label: string;
}

// ---------------------------------------------------------------------------
// Clearance
// ---------------------------------------------------------------------------

/**
 * Build (or rebuild) the clearance list. Safe to run again as things settle —
 * a unique index means an item already on the case is not added twice.
 */
export function GenerateClearanceButton({
  caseId,
  regenerate,
}: {
  caseId: string;
  regenerate: boolean;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant={regenerate ? "outline" : "default"}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await generateClearanceAction(caseId);
          if (result.ok) {
            toast.success(
              `Clearance list built from the live records — ${plural(
                result.data.items,
                "item",
              )} considered.`,
            );
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      <ListChecks className="size-4" aria-hidden />
      {pending
        ? "Working…"
        : regenerate
          ? "Refresh clearance list"
          : "Generate clearance list"}
    </Button>
  );
}

type ItemMode = "clear" | "waive" | "reopen";

const ITEM_MODE_COPY: Record<
  ItemMode,
  {
    trigger: string;
    title: string;
    description: string;
    confirm: string;
    working: string;
    noteLabel: string;
    placeholder: string;
    required: boolean;
    destructive: boolean;
  }
> = {
  clear: {
    trigger: "Clear",
    title: "Clear this item",
    description:
      "Record that this has actually been settled. Who cleared it and when are stamped by the database.",
    confirm: "Clear item",
    working: "Clearing…",
    noteLabel: "Note (optional)",
    placeholder: "How it was settled — serial number returned, account disabled…",
    required: false,
    destructive: false,
  },
  waive: {
    trigger: "Waive",
    title: "Waive this item",
    description:
      "Waiving a mandatory item is what releases the final payment, so the reason is required and is kept on the record.",
    confirm: "Waive item",
    working: "Waiving…",
    noteLabel: "Reason",
    placeholder: "Why this does not have to be settled before final pay…",
    required: true,
    destructive: true,
  },
  reopen: {
    trigger: "Reopen",
    title: "Reopen this item",
    description:
      "The item goes back to outstanding and the clearance stamp is removed, so it no longer counts as settled.",
    confirm: "Reopen item",
    working: "Reopening…",
    noteLabel: "Note (optional)",
    placeholder: "Why this has to be looked at again…",
    required: false,
    destructive: true,
  },
};

/** Clear, waive or reopen one clearance item. */
export function ClearanceItemDialog({
  itemId,
  itemLabel,
  mode,
}: {
  itemId: string;
  itemLabel: string;
  mode: ItemMode;
}) {
  const copy = ITEM_MODE_COPY[mode];
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = () => {
    const trimmed = note.trim();
    if (copy.required && trimmed.length < WAIVER_REASON_MIN) {
      toast.error(
        `Give a reason of at least ${WAIVER_REASON_MIN} characters.`,
      );
      return;
    }
    startTransition(async () => {
      const result = await setClearanceItemAction(
        itemId,
        mode === "clear" ? "cleared" : mode === "waive" ? "waived" : "outstanding",
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          mode === "clear"
            ? "Item cleared."
            : mode === "waive"
              ? "Item waived."
              : "Item reopened.",
        );
        setOpen(false);
        setNote("");
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          {copy.trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <p className="rounded-md border px-3 py-2 text-sm">{itemLabel}</p>
          <div className="grid gap-2">
            <Label htmlFor={`item-note-${itemId}-${mode}`}>
              {copy.noteLabel}
              {copy.required ? (
                <span className="text-muted-foreground">
                  {" "}
                  (at least {WAIVER_REASON_MIN} characters)
                </span>
              ) : null}
            </Label>
            <Textarea
              id={`item-note-${itemId}-${mode}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder={copy.placeholder}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant={copy.destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={submit}
          >
            {pending ? copy.working : copy.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Add something the generated list could not know about. */
export function AddClearanceItemDialog({
  caseId,
  employees,
}: {
  caseId: string;
  employees: EmployeeOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addClearanceItemAction(prev, formData);
    if (result.ok) {
      toast.success("Item added to the clearance list.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="size-4" aria-hidden />
          Add an item
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a clearance item</DialogTitle>
          <DialogDescription>
            For anything the asset, loan, advance and leave records cannot show.
            A mandatory item blocks the final payment until it is cleared or
            waived with a reason.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="offboarding_id" value={caseId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="item-area">Area</Label>
              <select
                id="item-area"
                name="area"
                defaultValue="other"
                className={SELECT_CLASS}
              >
                {CLEARANCE_AREAS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("area")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="item-owner">Owner (optional)</Label>
              <select
                id="item-owner"
                name="owner_employee_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Nobody named</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                A named owner can clear this item themselves.
              </p>
              <FieldErrors errors={field("owner_employee_id")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="item-item">What has to be cleared</Label>
            <Input
              id="item-item"
              name="item"
              required
              minLength={3}
              maxLength={200}
              placeholder="Return the branch safe key"
            />
            <FieldErrors errors={field("item")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="item-detail">Detail (optional)</Label>
            <Textarea
              id="item-detail"
              name="detail"
              rows={2}
              maxLength={1000}
              placeholder="Anything the person clearing it needs to know."
            />
            <FieldErrors errors={field("detail")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="item-amount">Amount outstanding (optional)</Label>
              <Input
                id="item-amount"
                name="amount_outstanding"
                type="number"
                min={0}
                step="0.01"
              />
              <FieldErrors errors={field("amount_outstanding")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="item-currency">Currency</Label>
              <Input
                id="item-currency"
                name="currency_code"
                maxLength={3}
                placeholder="KES"
                className="uppercase"
              />
              <FieldErrors errors={field("currency_code")} />
            </div>
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="is_mandatory"
              defaultChecked
              className="mt-0.5 size-4"
            />
            <span>
              Mandatory
              <span className="block text-xs text-muted-foreground">
                Final pay cannot be approved while this is open.
              </span>
            </span>
          </label>
          <FieldErrors errors={field("is_mandatory")} />

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Final settlement
// ---------------------------------------------------------------------------

/**
 * Approve the final payment.
 *
 * The button is offered whenever the settlement is calculated and the caller
 * holds the approval permission — including while items are open, because the
 * database's refusal names the count and that is worth reading. The open items
 * are stated here first so the refusal is never a surprise.
 */
export function ApproveSettlementDialog({
  settlementId,
  netLabel,
  mandatoryOpen,
}: {
  settlementId: string;
  netLabel: string;
  mandatoryOpen: number;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const approve = () => {
    startTransition(async () => {
      const result = await approveSettlementAction(
        settlementId,
        note.trim() || undefined,
      );
      if (result.ok) {
        toast.success("Final settlement approved. Its figures are now frozen.");
        setOpen(false);
        setNote("");
      } else {
        // Surfaced verbatim: the database names how many mandatory clearance
        // items are still open.
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Approve final pay</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Approve the final payment?</DialogTitle>
          <DialogDescription>
            Approving freezes the figures — gross, deductions and net can no
            longer be changed. The net payable is {netLabel}.
          </DialogDescription>
        </DialogHeader>
        {mandatoryOpen > 0 ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {plural(mandatoryOpen, "mandatory clearance item")} still open. The
            database will refuse this until they are cleared, or waived with a
            reason.
          </p>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor={`approve-note-${settlementId}`}>
            Note (optional)
          </Label>
          <Textarea
            id={`approve-note-${settlementId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Anything that should sit with the approval on the record."
          />
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button disabled={pending} onClick={approve}>
            {pending ? "Approving…" : "Approve final pay"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Exit interview
// ---------------------------------------------------------------------------

export interface ExitInterviewValues {
  conducted_on: string | null;
  conducted_by_employee_id: string | null;
  declined: boolean;
  primary_reason: string | null;
  would_recommend: boolean | null;
  would_return: boolean | null;
  what_worked: string | null;
  what_did_not: string | null;
  management_feedback: string | null;
  suggestions: string | null;
  names_individuals: boolean;
  share_with_manager: boolean;
}

function triValue(value: boolean | null): string {
  if (value === null) return "";
  return value ? "yes" : "no";
}

/**
 * Record or amend the exit interview.
 *
 * The sharing choice is the consequential one on this form, so it is stated in
 * full rather than reduced to a label: by default the line manager cannot read
 * this at all, and ticking the box is what lets them.
 */
export function ExitInterviewDialog({
  caseId,
  employees,
  existing,
}: {
  caseId: string;
  employees: EmployeeOption[];
  existing: ExitInterviewValues | null;
}) {
  const [open, setOpen] = useState(false);
  const [declined, setDeclined] = useState(existing?.declined ?? false);
  const [share, setShare] = useState(existing?.share_with_manager ?? false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordExitInterviewAction(prev, formData);
    if (result.ok) {
      toast.success("Exit interview recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          {existing ? "Amend exit interview" : "Record exit interview"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Exit interview</DialogTitle>
          <DialogDescription>
            This record is restricted. It is readable by the leaver, by
            offboarding managers, and by the line manager only if the sharing
            box below is ticked.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="offboarding_id" value={caseId} />

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="declined"
              checked={declined}
              onChange={(event) => setDeclined(event.target.checked)}
              className="mt-0.5 size-4"
            />
            <span>
              The employee declined an exit interview
              <span className="block text-xs text-muted-foreground">
                Recorded as offered and declined, which is itself worth knowing.
              </span>
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="exit-date">Conducted on</Label>
              <Input
                id="exit-date"
                name="conducted_on"
                type="date"
                defaultValue={existing?.conducted_on ?? todayIso()}
              />
              <FieldErrors errors={field("conducted_on")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="exit-by">Conducted by</Label>
              <select
                id="exit-by"
                name="conducted_by_employee_id"
                defaultValue={existing?.conducted_by_employee_id ?? ""}
                className={SELECT_CLASS}
              >
                <option value="">Not recorded</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("conducted_by_employee_id")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="exit-reason">Main reason for leaving</Label>
              <select
                id="exit-reason"
                name="primary_reason"
                defaultValue={existing?.primary_reason ?? ""}
                disabled={declined}
                className={SELECT_CLASS}
              >
                <option value="">Not recorded</option>
                {EXIT_REASON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("primary_reason")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="exit-recommend">Would recommend us</Label>
              <select
                id="exit-recommend"
                name="would_recommend"
                defaultValue={triValue(existing?.would_recommend ?? null)}
                disabled={declined}
                className={SELECT_CLASS}
              >
                <option value="">Not recorded</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
              <FieldErrors errors={field("would_recommend")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="exit-return">Would return</Label>
              <select
                id="exit-return"
                name="would_return"
                defaultValue={triValue(existing?.would_return ?? null)}
                disabled={declined}
                className={SELECT_CLASS}
              >
                <option value="">Not recorded</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
              <FieldErrors errors={field("would_return")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="exit-worked">What worked well</Label>
            <Textarea
              id="exit-worked"
              name="what_worked"
              rows={3}
              maxLength={4000}
              disabled={declined}
              defaultValue={existing?.what_worked ?? ""}
            />
            <FieldErrors errors={field("what_worked")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="exit-didnot">What did not</Label>
            <Textarea
              id="exit-didnot"
              name="what_did_not"
              rows={3}
              maxLength={4000}
              disabled={declined}
              defaultValue={existing?.what_did_not ?? ""}
            />
            <FieldErrors errors={field("what_did_not")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="exit-management">Feedback on management</Label>
            <Textarea
              id="exit-management"
              name="management_feedback"
              rows={3}
              maxLength={4000}
              disabled={declined}
              defaultValue={existing?.management_feedback ?? ""}
            />
            <FieldErrors errors={field("management_feedback")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="exit-suggestions">Suggestions</Label>
            <Textarea
              id="exit-suggestions"
              name="suggestions"
              rows={3}
              maxLength={4000}
              disabled={declined}
              defaultValue={existing?.suggestions ?? ""}
            />
            <FieldErrors errors={field("suggestions")} />
          </div>

          <div className="grid gap-3 rounded-md border p-3">
            <p className="text-sm font-medium">Who may read this</p>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="names_individuals"
                defaultChecked={existing?.names_individuals ?? false}
                className="mt-0.5 size-4"
              />
              <span>
                This feedback names individuals
                <span className="block text-xs text-muted-foreground">
                  Marks the record so reporting can leave it out of anything a
                  named person could read.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="share_with_manager"
                checked={share}
                onChange={(event) => setShare(event.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>
                Share with the line manager
                <span className="block text-xs text-muted-foreground">
                  Only tick this if the leaver agreed to it. Unticked, the line
                  manager cannot read this record at all — which is the point,
                  since they are often what it is about.
                </span>
              </span>
            </label>
            {share ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                The line manager will be able to read every answer above,
                including the feedback on management.
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save exit interview"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Closing the case
// ---------------------------------------------------------------------------

/**
 * Close the case.
 *
 * The dialog says plainly what completion does to the employee record, because
 * it is the one irreversible thing on this page: the person stops appearing in
 * the active workforce.
 */
export function CompleteOffboardingDialog({
  caseId,
  employeeName,
  reason,
  mandatoryOpen,
  settlementStatus,
}: {
  caseId: string;
  employeeName: string;
  reason: string;
  mandatoryOpen: number;
  settlementStatus: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const employmentStatus = employmentStatusFromReason(reason);
  const settlementBlocking =
    settlementStatus !== null &&
    settlementStatus !== "approved" &&
    settlementStatus !== "paid";

  const complete = () => {
    startTransition(async () => {
      const result = await completeOffboardingAction(
        caseId,
        note.trim() || undefined,
      );
      if (result.ok) {
        toast.success("Offboarding completed. The employee record is archived.");
        setOpen(false);
        setNote("");
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">Complete offboarding</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Complete this offboarding?</DialogTitle>
          <DialogDescription>
            The case closes and {employeeName}&rsquo;s record is{" "}
            <strong>archived, not deleted</strong> — the history has to survive
            the person leaving. Their employment status is set from the reason
            on this case ({reasonLabel(reason)}), which makes it{" "}
            <strong>{employmentStatus}</strong>. They stop appearing in the
            active workforce, and everything recorded about them stays.
          </DialogDescription>
        </DialogHeader>

        {mandatoryOpen > 0 ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {plural(mandatoryOpen, "mandatory clearance item")} still open. The
            database will refuse this.
          </p>
        ) : null}
        {settlementBlocking ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            The final settlement is {settlementStatus} — it must be approved
            before the case can be closed.
          </p>
        ) : null}

        <div className="grid gap-2">
          <Label htmlFor={`complete-note-${caseId}`}>Note (optional)</Label>
          <Textarea
            id={`complete-note-${caseId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Anything that should sit with the closure on the record."
          />
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button variant="destructive" disabled={pending} onClick={complete}>
            {pending ? "Completing…" : "Complete and archive"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
