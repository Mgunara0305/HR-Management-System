"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { acknowledgePolicyVersionAction } from "@/domains/policies/actions";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldErrors, FormError } from "@/components/forms/form-message";

/**
 * Record that this person has read a version.
 *
 * The record is kept against the exact version shown above it and cannot be
 * edited or removed afterwards, so the control says plainly what it does
 * before it is pressed.
 */
export function AcknowledgeForm({
  versionId,
  policyTitle,
  versionNumber,
}: {
  versionId: string;
  policyTitle: string;
  versionNumber: number;
}) {
  const router = useRouter();
  const [showNote, setShowNote] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await acknowledgePolicyVersionAction(prev, formData);
    if (result.ok) {
      toast.success(`Acknowledgement recorded for ${policyTitle}.`);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <form action={formAction} className="grid gap-3" noValidate>
      <FormError message={failure?.message} />
      <input type="hidden" name="version_id" value={versionId} />

      {showNote ? (
        <div className="grid gap-2">
          <Label htmlFor={`ack-note-${versionId}`}>
            Note (optional) — kept with your acknowledgement
          </Label>
          <Input
            id={`ack-note-${versionId}`}
            name="note"
            maxLength={1000}
            placeholder="Anything you want recorded alongside it"
          />
          <FieldErrors errors={failure?.fieldErrors?.note} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Recording…" : "I have read and understood"}
        </Button>
        {showNote ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowNote(true)}
          >
            Add a note
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          This records that you have read version {versionNumber}. It is kept on
          your record and cannot be edited afterwards.
        </span>
      </div>
    </form>
  );
}
