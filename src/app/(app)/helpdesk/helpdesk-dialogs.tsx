"use client";

import { useActionState, useState, useTransition } from "react";
import {
  CheckCircle2,
  Lock,
  MessageSquare,
  Plus,
  Settings2,
  StickyNote,
  Timer,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";

import {
  addInternalNoteAction,
  assignTicketAction,
  changeTicketStatusAction,
  closeTicketAction,
  raiseTicketAction,
  replyToEmployeeAction,
  resolveTicketAction,
  saveHelpdeskCategoryAction,
  saveSlaTargetAction,
} from "@/domains/helpdesk/actions";
import {
  PRIORITY_OPTIONS,
  RESOLUTION_MIN,
  WORKING_STATUS_OPTIONS,
} from "@/domains/helpdesk/format";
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
  name: string;
  employeeNumber: string | null;
}

export interface CategoryOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  defaultPriority: string;
  isConfidential: boolean;
  assignedTeam: string | null;
  isArchived: boolean;
}

/** Shared wrapper: run a form action, toast on success, close the dialog. */
function useDialogForm(
  action: (
    prev: ActionResult | undefined,
    formData: FormData,
  ) => Promise<ActionResult>,
  successMessage: string,
  close: () => void,
) {
  return useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await action(prev, formData);
      if (result.ok) {
        toast.success(successMessage);
        close();
      } else {
        // The database's own words, not a rewording of them: it refuses to
        // resolve a ticket with no note saying what was done, and that refusal
        // is more use to the reader than "something went wrong". The inline
        // banner keeps it on screen after the toast has gone.
        toast.error(result.message);
      }
      return result;
    },
    undefined,
  );
}

function fieldErrors(state: ActionResult | undefined, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}

function failureMessage(state: ActionResult | undefined) {
  return state && !state.ok ? state.message : undefined;
}

// ---------------------------------------------------------------------------
// Raising on somebody's behalf
// ---------------------------------------------------------------------------

/**
 * HR raises a ticket for an employee — typically from a phone call or a visit
 * to the office. The ticket belongs to that employee, who can then read and
 * answer it from their own requests page.
 */
export function RaiseOnBehalfDialog({
  categories,
  employees,
}: {
  categories: CategoryOption[];
  employees: EmployeeOption[];
}) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [state, formAction, pending] = useActionState<
    ActionResult<{ ticketId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await raiseTicketAction(prev, formData);
    if (result.ok) {
      toast.success("Ticket raised on the employee's behalf.");
      setOpen(false);
      setCategoryId("");
    }
    return result;
  }, undefined);

  const chosen = categories.find((category) => category.id === categoryId);
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          Raise for an employee
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Raise a ticket for an employee</DialogTitle>
          <DialogDescription>
            Use this when somebody asks in person or by phone. The ticket is
            recorded in their name and appears on their own requests page, so
            they can follow it and rate the answer.
          </DialogDescription>
        </DialogHeader>
        {employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No employee record is visible to you here, so a ticket cannot be
            raised on anybody&apos;s behalf.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={state && !state.ok ? state.message : undefined} />
            <div className="grid gap-2">
              <Label htmlFor="behalf-employee">Employee</Label>
              <select
                id="behalf-employee"
                name="for_employee_id"
                required
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="" disabled>
                  Choose an employee…
                </option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                    {employee.employeeNumber ? ` (${employee.employeeNumber})` : ""}
                  </option>
                ))}
              </select>
              <FieldErrors errors={errors?.for_employee_id} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="behalf-category">Category</Label>
                <select
                  id="behalf-category"
                  name="category_id"
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value="">Not categorised</option>
                  {categories
                    .filter((category) => !category.isArchived)
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </select>
                {chosen?.isConfidential ? (
                  <p className="text-xs text-muted-foreground">
                    This category is confidential; the ticket is marked as such.
                  </p>
                ) : null}
                <FieldErrors errors={errors?.category_id} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="behalf-priority">Priority</Label>
                <select
                  id="behalf-priority"
                  name="priority"
                  key={chosen?.defaultPriority ?? "normal"}
                  defaultValue={chosen?.defaultPriority ?? "normal"}
                  className={SELECT_CLASS}
                >
                  {PRIORITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  The service target is stamped on the ticket from the priority
                  at the moment it is opened.
                </p>
                <FieldErrors errors={errors?.priority} />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="behalf-subject">Subject</Label>
              <Input
                id="behalf-subject"
                name="subject"
                required
                minLength={5}
                maxLength={200}
                placeholder="Employment confirmation letter for a bank"
              />
              <FieldErrors errors={errors?.subject} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="behalf-detail">Detail</Label>
              <Textarea
                id="behalf-detail"
                name="detail"
                rows={5}
                required
                minLength={10}
                maxLength={8000}
                placeholder="What they asked for, in their words where you can."
              />
              <FieldErrors errors={errors?.detail} />
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Raise ticket"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Create or amend a category. Categories carry the confidentiality flag. */
export function CategoryDialog({
  companyId,
  category,
}: {
  companyId: string;
  category?: CategoryOption;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    saveHelpdeskCategoryAction,
    category ? "Category updated." : "Category created.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size={category ? "xs" : "sm"}>
          {category ? (
            "Edit"
          ) : (
            <>
              <Plus className="size-4" aria-hidden />
              Add category
            </>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {category ? `Edit ${category.name}` : "Add a helpdesk category"}
          </DialogTitle>
          <DialogDescription>
            Categories decide the default urgency of what arrives under them,
            and whether the ticket is treated as confidential.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="company_id" value={companyId} />
          {category ? (
            <input type="hidden" name="category_id" value={category.id} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`cat-code-${category?.id ?? "new"}`}>Code</Label>
              <Input
                id={`cat-code-${category?.id ?? "new"}`}
                name="code"
                required
                minLength={2}
                maxLength={30}
                defaultValue={category?.code ?? ""}
                placeholder="PAY"
              />
              <FieldErrors errors={fieldErrors(state, "code")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`cat-priority-${category?.id ?? "new"}`}>
                Default priority
              </Label>
              <select
                id={`cat-priority-${category?.id ?? "new"}`}
                name="default_priority"
                defaultValue={category?.defaultPriority ?? "normal"}
                className={SELECT_CLASS}
              >
                {PRIORITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "default_priority")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`cat-name-${category?.id ?? "new"}`}>Name</Label>
            <Input
              id={`cat-name-${category?.id ?? "new"}`}
              name="name"
              required
              minLength={2}
              maxLength={120}
              defaultValue={category?.name ?? ""}
              placeholder="Pay and payslips"
            />
            <FieldErrors errors={fieldErrors(state, "name")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`cat-desc-${category?.id ?? "new"}`}>
              Description (optional)
            </Label>
            <Textarea
              id={`cat-desc-${category?.id ?? "new"}`}
              name="description"
              rows={2}
              maxLength={500}
              defaultValue={category?.description ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "description")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`cat-team-${category?.id ?? "new"}`}>
              Assigned team (optional)
            </Label>
            <Input
              id={`cat-team-${category?.id ?? "new"}`}
              name="assigned_team"
              maxLength={120}
              defaultValue={category?.assignedTeam ?? ""}
              placeholder="Payroll"
            />
            <FieldErrors errors={fieldErrors(state, "assigned_team")} />
          </div>

          <div className="grid gap-2">
            <div className="flex items-center gap-2">
              <input
                id={`cat-conf-${category?.id ?? "new"}`}
                name="is_confidential"
                type="checkbox"
                defaultChecked={category?.isConfidential ?? false}
                className="size-4 rounded border-input"
              />
              <Label
                htmlFor={`cat-conf-${category?.id ?? "new"}`}
                className="font-normal"
              >
                Tickets in this category are confidential
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                id={`cat-arch-${category?.id ?? "new"}`}
                name="is_archived"
                type="checkbox"
                defaultChecked={category?.isArchived ?? false}
                className="size-4 rounded border-input"
              />
              <Label
                htmlFor={`cat-arch-${category?.id ?? "new"}`}
                className="font-normal"
              >
                Archived — no longer offered when raising a ticket
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : category ? "Save category" : "Add category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Set a response and resolution target for a priority, from a date. */
export function SlaTargetDialog({
  companyId,
  categories,
}: {
  companyId: string;
  categories: CategoryOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    saveSlaTargetAction,
    "Service target saved.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Timer className="size-4" aria-hidden />
          Set a service target
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Set a service target</DialogTitle>
          <DialogDescription>
            Targets are effective-dated. Each ticket is stamped with the target
            in force when it was opened, so changing this cannot make a ticket
            that missed its target look compliant afterwards.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="company_id" value={companyId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="sla-priority">Priority</Label>
              <select
                id="sla-priority"
                name="priority"
                defaultValue="normal"
                className={SELECT_CLASS}
              >
                {PRIORITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "priority")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sla-category">Category (optional)</Label>
              <select
                id="sla-category"
                name="category_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Every category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                A target for a named category beats the general one.
              </p>
              <FieldErrors errors={fieldErrors(state, "category_id")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="sla-respond">Respond within (hours)</Label>
              <Input
                id="sla-respond"
                name="respond_within_hours"
                type="number"
                step="0.5"
                min="0.5"
                required
                defaultValue="8"
              />
              <FieldErrors errors={fieldErrors(state, "respond_within_hours")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sla-resolve">Resolve within (hours)</Label>
              <Input
                id="sla-resolve"
                name="resolve_within_hours"
                type="number"
                step="0.5"
                min="0.5"
                required
                defaultValue="72"
              />
              <FieldErrors errors={fieldErrors(state, "resolve_within_hours")} />
            </div>
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="sla-from">Effective from</Label>
            <Input
              id="sla-from"
              name="effective_from"
              type="date"
              required
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <FieldErrors errors={fieldErrors(state, "effective_from")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save target"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Handling a ticket
// ---------------------------------------------------------------------------

export function AssignTicketDialog({
  ticketId,
  employees,
  currentAssigneeId,
  size = "sm",
}: {
  ticketId: string;
  employees: EmployeeOption[];
  currentAssigneeId: string | null;
  size?: "xs" | "sm";
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    assignTicketAction,
    "Ticket assigned.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size={size}>
          <UserCheck className="size-4" aria-hidden />
          {currentAssigneeId ? "Reassign" : "Assign"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Assign this ticket</DialogTitle>
          <DialogDescription>
            The assignee can read the ticket whatever else they hold, and is the
            person notified when it passes its resolution target.
          </DialogDescription>
        </DialogHeader>
        {employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No employee record is visible to you here, so an assignee cannot be
            chosen.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failureMessage(state)} />
            <input type="hidden" name="ticket_id" value={ticketId} />
            <div className="grid gap-2">
              <Label htmlFor={`assign-${ticketId}`}>Assign to</Label>
              <select
                id={`assign-${ticketId}`}
                name="assigned_to_employee_id"
                required
                defaultValue={currentAssigneeId ?? ""}
                className={SELECT_CLASS}
              >
                <option value="" disabled>
                  Choose an employee…
                </option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                    {employee.employeeNumber ? ` (${employee.employeeNumber})` : ""}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "assigned_to_employee_id")} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Assign"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Reply to the employee. They read this; it is not an internal note. */
export function ReplyDialog({ ticketId }: { ticketId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    replyToEmployeeAction,
    "Reply sent to the employee.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <MessageSquare className="size-4" aria-hidden />
          Reply to the employee
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Reply to the employee</DialogTitle>
          <DialogDescription>
            The employee reads this on their own requests page. The first reply
            is what the response target is measured against.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="ticket_id" value={ticketId} />
          <div className="grid gap-2">
            <Label htmlFor={`reply-${ticketId}`}>Message</Label>
            <Textarea
              id={`reply-${ticketId}`}
              name="body"
              rows={6}
              required
              minLength={2}
              maxLength={8000}
              placeholder="Write it as the employee will read it."
            />
            <FieldErrors errors={fieldErrors(state, "body")} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send reply"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add an internal note. The employee cannot read it. */
export function InternalNoteDialog({ ticketId }: { ticketId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    addInternalNoteAction,
    "Internal note added.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <StickyNote className="size-4" aria-hidden />
          Add an internal note
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add an internal note</DialogTitle>
          <DialogDescription>
            Only people handling this ticket can read a note — the database
            keeps internal notes out of what the employee is shown. Write a
            reply instead if it is meant for them.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="ticket_id" value={ticketId} />
          <div className="grid gap-2">
            <Label htmlFor={`note-${ticketId}`}>Note</Label>
            <Textarea
              id={`note-${ticketId}`}
              name="body"
              rows={5}
              required
              minLength={2}
              maxLength={8000}
              placeholder="What you checked, who you asked, what is still outstanding."
            />
            <FieldErrors errors={fieldErrors(state, "body")} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add note"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Move the ticket between working statuses. Resolving is not offered here: the
 * database refuses a resolution without a note, so it has its own control.
 */
export function StatusControls({
  ticketId,
  status,
}: {
  ticketId: string;
  status: string;
}) {
  const [pending, startTransition] = useTransition();

  const change = (
    next: "acknowledged" | "in_progress" | "waiting_on_employee" | "cancelled",
    message: string,
  ) => {
    startTransition(async () => {
      const result = await changeTicketStatusAction(ticketId, next);
      if (result.ok) toast.success(message);
      else toast.error(result.message);
    });
  };

  const options = WORKING_STATUS_OPTIONS.filter(
    (option) => option.value !== status,
  );
  if (options.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Button
          key={option.value}
          variant={option.value === "cancelled" ? "ghost" : "outline"}
          size="sm"
          disabled={pending}
          title={option.description}
          onClick={() =>
            change(
              option.value as
                | "acknowledged"
                | "in_progress"
                | "waiting_on_employee"
                | "cancelled",
              `Ticket marked ${option.label.toLowerCase()}.`,
            )
          }
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

/** Resolve the ticket. The database refuses this without a note. */
export function ResolveDialog({
  ticketId,
  existingResolution,
}: {
  ticketId: string;
  existingResolution: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [resolution, setResolution] = useState(existingResolution ?? "");
  const [state, formAction, pending] = useDialogForm(
    resolveTicketAction,
    "Ticket resolved.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CheckCircle2 className="size-4" aria-hidden />
          {existingResolution ? "Revise resolution" : "Resolve"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Resolve this ticket</DialogTitle>
          <DialogDescription>
            The database will not accept a resolved ticket without a note saying
            what was done. The employee reads that note, and rates the answer
            against it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="ticket_id" value={ticketId} />
          <div className="grid gap-2">
            <Label htmlFor={`resolution-${ticketId}`}>
              What was done{" "}
              <span className="text-muted-foreground">
                (at least {RESOLUTION_MIN} characters)
              </span>
            </Label>
            <Textarea
              id={`resolution-${ticketId}`}
              name="resolution"
              rows={5}
              required
              minLength={RESOLUTION_MIN}
              maxLength={4000}
              value={resolution}
              onChange={(event) => setResolution(event.target.value)}
              placeholder="The letter was issued on 28 July and emailed to the address on file."
            />
            <p className="text-xs text-muted-foreground">
              {resolution.trim().length}/{RESOLUTION_MIN} characters
            </p>
            <FieldErrors errors={fieldErrors(state, "resolution")} />
          </div>

          <div className="grid gap-2">
            <div className="flex items-center gap-2">
              <input
                id={`send-${ticketId}`}
                name="send_to_employee"
                type="checkbox"
                defaultChecked
                className="size-4 rounded border-input"
              />
              <Label htmlFor={`send-${ticketId}`} className="font-normal">
                Also send this to the employee as a reply
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                id={`close-${ticketId}`}
                name="close"
                type="checkbox"
                className="size-4 rounded border-input"
              />
              <Label htmlFor={`close-${ticketId}`} className="font-normal">
                Close it as well — the employee can still rate a closed ticket
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Resolve ticket"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Close a ticket that has already been resolved. */
export function CloseTicketButton({ ticketId }: { ticketId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await closeTicketAction(ticketId);
          if (result.ok) toast.success("Ticket closed.");
          else toast.error(result.message);
        })
      }
    >
      <Lock className="size-4" aria-hidden />
      {pending ? "Closing…" : "Close ticket"}
    </Button>
  );
}

/** A small marker so the configuration card reads as configuration. */
export function ConfigurationHint() {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Settings2 className="size-3" aria-hidden />
      Configuration
    </span>
  );
}
