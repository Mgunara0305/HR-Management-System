"use client";

import { useActionState, useState, useTransition } from "react";
import { MessageSquare, Plus, Star } from "lucide-react";
import { toast } from "sonner";

import {
  addEmployeeMessageAction,
  raiseTicketAction,
  rateTicketAction,
} from "@/domains/helpdesk/actions";
import {
  MESSAGE_MIN,
  PRIORITY_OPTIONS,
  RATING_OPTIONS,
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

export interface RequestCategoryOption {
  id: string;
  name: string;
  description: string | null;
  defaultPriority: string;
  isConfidential: boolean;
}

function fieldErrors(state: ActionResult<unknown> | undefined, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}

function failureMessage(state: ActionResult<unknown> | undefined) {
  return state && !state.ok ? state.message : undefined;
}

/**
 * Raise a ticket in your own name.
 *
 * No employee id is sent: the action reads the raiser from the database, so
 * this form cannot raise a ticket in anybody else's name.
 */
export function RaiseRequestForm({
  categories,
}: {
  categories: RequestCategoryOption[];
}) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [state, formAction, pending] = useActionState<
    ActionResult<{ ticketId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await raiseTicketAction(prev, formData);
    if (result.ok) {
      toast.success("Your request has been raised.");
      setOpen(false);
      setCategoryId("");
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const chosen = categories.find((category) => category.id === categoryId);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          Raise a request
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Ask HR something</DialogTitle>
          <DialogDescription>
            Your request goes to the HR helpdesk. The people who handle it can
            read it, and so can anybody it is assigned to. Your manager cannot.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="my-request-category">What is it about?</Label>
              <select
                id="my-request-category"
                name="category_id"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className={SELECT_CLASS}
              >
                <option value="">Something else</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              {chosen?.description ? (
                <p className="text-xs text-muted-foreground">{chosen.description}</p>
              ) : null}
              {chosen?.isConfidential ? (
                <p className="text-xs text-muted-foreground">
                  Requests in this category are treated as confidential.
                </p>
              ) : null}
              <FieldErrors errors={fieldErrors(state, "category_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="my-request-priority">How urgent is it?</Label>
              <select
                id="my-request-priority"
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
                This sets the time HR undertakes to answer in.
              </p>
              <FieldErrors errors={fieldErrors(state, "priority")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="my-request-subject">Subject</Label>
            <Input
              id="my-request-subject"
              name="subject"
              required
              minLength={5}
              maxLength={200}
              placeholder="Employment confirmation letter for my bank"
            />
            <FieldErrors errors={fieldErrors(state, "subject")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="my-request-detail">Detail</Label>
            <Textarea
              id="my-request-detail"
              name="detail"
              rows={5}
              required
              minLength={10}
              maxLength={8000}
              placeholder="What you need, and anything that would help whoever picks it up."
            />
            <FieldErrors errors={fieldErrors(state, "detail")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Raise request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add to your own ticket. The database only accepts this from the raiser. */
export function AddMessageForm({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addEmployeeMessageAction(prev, formData);
    if (result.ok) toast.success("Sent to the helpdesk.");
    else toast.error(result.message);
    return result;
  }, undefined);

  return (
    <form action={formAction} className="grid gap-2" noValidate>
      <FormError message={failureMessage(state)} />
      <input type="hidden" name="ticket_id" value={ticketId} />
      <Label htmlFor={`my-message-${ticketId}`} className="text-xs">
        Add something to this request
      </Label>
      <Textarea
        id={`my-message-${ticketId}`}
        name="body"
        rows={3}
        required
        minLength={MESSAGE_MIN}
        maxLength={8000}
        placeholder="Anything else the helpdesk needs from you."
      />
      <FieldErrors errors={fieldErrors(state, "body")} />
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          <MessageSquare className="size-4" aria-hidden />
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}

/**
 * Rate the answer.
 *
 * `rate_helpdesk_ticket` refuses a rating from anybody but the person who
 * raised the ticket, and refuses one before the ticket is resolved. Neither
 * refusal is reworded here.
 */
export function RateAnswerForm({
  ticketId,
  existingRating,
}: {
  ticketId: string;
  existingRating: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existingRating ?? 0);
  const [comment, setComment] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = () => {
    if (rating < 1 || rating > 5) {
      toast.error("Choose a rating between 1 and 5.");
      return;
    }
    startTransition(async () => {
      const result = await rateTicketAction(ticketId, rating, comment);
      if (result.ok) {
        toast.success("Thank you — your rating has been recorded.");
        setOpen(false);
        setComment("");
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Star className="size-4" aria-hidden />
          {existingRating === null ? "Rate the answer" : "Change your rating"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>How was the answer?</DialogTitle>
          <DialogDescription>
            Only you can rate this — it is your request. Ratings are used to see
            how the helpdesk is doing overall, and a handful of them is not
            enough to mean anything, which the figures say plainly.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Your rating</legend>
            {RATING_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-2 text-sm"
                htmlFor={`rate-${ticketId}-${option.value}`}
              >
                <input
                  id={`rate-${ticketId}-${option.value}`}
                  type="radio"
                  name={`rate-${ticketId}`}
                  value={option.value}
                  checked={rating === option.value}
                  onChange={() => setRating(option.value)}
                  className="size-4"
                />
                {option.label}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-2">
            <Label htmlFor={`rate-comment-${ticketId}`}>
              Anything you want to add (optional)
            </Label>
            <Textarea
              id={`rate-comment-${ticketId}`}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="What was good, or what would have helped."
            />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={pending} onClick={submit}>
            {pending ? "Saving…" : "Send rating"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
