"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { EyeOff, Send, ShieldAlert } from "lucide-react";

import type { ActionResult } from "@/lib/errors";
import { reportIncidentAction } from "@/domains/safety/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";
import { INCIDENT_TYPE_OPTIONS, SEVERITY_OPTIONS } from "../format";

interface Reported {
  incidentId: string;
  reference: string | null;
  anonymous: boolean;
}

const selectClass =
  "border-input h-10 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * A `datetime-local` value is wall-clock time with no zone. Converting it in
 * the browser, where the zone is known, and posting the instant keeps the
 * server out of a guess it cannot make correctly.
 */
function toUtcIso(local: string): string {
  if (!local) return "";
  const parsed = new Date(local);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

/** `datetime-local` wants the local wall clock, not an ISO instant. */
function nowLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

export function ReportForm({
  companyId,
  companyName,
  canReadSafety,
}: {
  companyId: string;
  companyName: string;
  canReadSafety: boolean;
}) {
  const [anonymous, setAnonymous] = useState(false);
  const [type, setType] = useState("near_miss");
  const [formKey, setFormKey] = useState(0);

  const [state, formAction, pending] = useActionState<
    ActionResult<Reported> | undefined,
    FormData
  >(async (prev, formData) => {
    formData.set("occurred_at", toUtcIso(String(formData.get("occurred_at_local") ?? "")));
    return reportIncidentAction(prev, formData);
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const success = state && state.ok ? state.data : undefined;
  const isNearMiss = type === "near_miss";

  if (success) {
    return (
      <div className="grid gap-4">
        <div
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-900 dark:bg-emerald-950"
        >
          <h2 className="text-base font-semibold text-emerald-900 dark:text-emerald-100">
            Thank you — this has been recorded.
          </h2>
          <p className="mt-2 text-sm text-emerald-900/90 dark:text-emerald-100/90">
            {success.reference
              ? `It is on the safety register as ${success.reference}.`
              : "It is on the safety register."}{" "}
            {success.anonymous
              ? "Nothing identifying you was stored: no name, no account, and no audit entry naming you."
              : "The safety team will pick it up from here. Nobody is looking for someone to blame."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setFormKey((key) => key + 1)} asChild={false}>
            Report something else
          </Button>
          {canReadSafety ? (
            <Button variant="outline" asChild>
              <Link href={`/safety/incidents/${success.incidentId}`}>Open the record</Link>
            </Button>
          ) : null}
          <Button variant="ghost" asChild>
            <Link href="/my/safety">Back to my safety</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form key={formKey} action={formAction} className="grid gap-5" noValidate>
      <input type="hidden" name="company_id" value={companyId} />
      <FormError message={failure?.message} />

      {/* Anonymity first, because deciding it afterwards is not really a choice. */}
      <div
        className={
          anonymous
            ? "rounded-lg border-2 border-primary bg-primary/5 p-4"
            : "rounded-lg border-2 border-dashed p-4"
        }
      >
        <div className="flex items-start gap-3">
          <Checkbox
            id="report-anonymously"
            name="report_anonymously"
            checked={anonymous}
            onCheckedChange={(value) => setAnonymous(value === true)}
            className="mt-0.5"
          />
          <div className="grid gap-1">
            <Label htmlFor="report-anonymously" className="text-base font-medium">
              <EyeOff className="size-4" aria-hidden />
              Report this anonymously
            </Label>
            <p className="text-sm text-muted-foreground">
              {anonymous
                ? "Nothing about you will be stored with this report — no employee record, no account, and no audit entry naming you. Nobody will be able to come back to you with questions, so please put anything useful in the description."
                : "Your name goes with the report so the safety team can ask you what they need to. Tick this if you would rather it did not."}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="incident_type">What sort of thing is this?</Label>
        <select
          id="incident_type"
          name="incident_type"
          className={selectClass}
          value={type}
          onChange={(event) => setType(event.target.value)}
        >
          {INCIDENT_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {isNearMiss ? (
          <p className="text-sm text-muted-foreground">
            Near misses are the most useful thing you can report. Nothing went wrong
            this time, which is exactly why it is worth writing down.
          </p>
        ) : null}
        <FieldErrors errors={failure?.fieldErrors?.incident_type} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="description">What happened?</Label>
        <Textarea
          id="description"
          name="description"
          rows={5}
          maxLength={4000}
          placeholder="A sentence or two is plenty. What you saw, and what could have gone wrong."
        />
        <FieldErrors errors={failure?.fieldErrors?.description} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="location_detail">Where?</Label>
          <Input
            id="location_detail"
            name="location_detail"
            maxLength={300}
            placeholder="e.g. Avondale branch — loading bay"
          />
          <FieldErrors errors={failure?.fieldErrors?.location_detail} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="occurred_at_local">When?</Label>
          <Input
            id="occurred_at_local"
            name="occurred_at_local"
            type="datetime-local"
            defaultValue={nowLocal()}
          />
          <FieldErrors errors={failure?.fieldErrors?.occurred_at} />
        </div>
      </div>

      {isNearMiss ? (
        <input type="hidden" name="severity" value="near_miss" />
      ) : (
        <div className="grid gap-2">
          <Label htmlFor="severity">How bad was it?</Label>
          <select
            id="severity"
            name="severity"
            className={selectClass}
            defaultValue="minor"
          >
            {SEVERITY_OPTIONS.filter((option) => option.value !== "near_miss").map(
              (option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ),
            )}
          </select>
          <p className="text-sm text-muted-foreground">
            A rough answer is fine. The safety team will grade it properly once they
            have looked.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.severity} />
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="immediate_action">
          Was anything done at the time?
          <span className="ml-1 text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="immediate_action"
          name="immediate_action"
          rows={2}
          maxLength={2000}
          placeholder="e.g. the area was taped off, the machine was switched off"
        />
        <FieldErrors errors={failure?.fieldErrors?.immediate_action} />
      </div>

      <div className="flex items-center gap-2">
        <Checkbox id="work_stopped" name="work_stopped" />
        <Label htmlFor="work_stopped" className="font-normal">
          Work had to stop
        </Label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          <Send className="size-4" aria-hidden />
          {pending ? "Sending…" : anonymous ? "Send anonymously" : "Send report"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Recorded against {companyName}.
        </p>
      </div>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          A safety report describes what happened to a system, not what someone did
          wrong. Nothing you write here feeds a disciplinary process.
        </span>
      </p>
    </form>
  );
}
