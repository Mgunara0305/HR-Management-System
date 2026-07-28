"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { clockAction } from "@/domains/attendance/actions";
import { Button } from "@/components/ui/button";

export type ClockState = "none" | "working" | "break" | "done";

type ClockKind = "in" | "out" | "break_start" | "break_end";

/**
 * Button set for the clock card. The current state is derived server-side
 * from today's raw clock events; every click records the current time via
 * the clockAction server action and the page revalidates.
 */
export function ClockButtons({ state }: { state: ClockState }) {
  const [pending, startTransition] = useTransition();

  const run = (kind: ClockKind, message: string) => {
    startTransition(async () => {
      const result = await clockAction(kind);
      if (result.ok) {
        toast.success(message);
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {state === "none" ? (
          <Button disabled={pending} onClick={() => run("in", "Clocked in.")}>
            {pending ? "Recording…" : "Clock in"}
          </Button>
        ) : null}
        {state === "working" ? (
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run("break_start", "Break started.")}
            >
              Start break
            </Button>
            <Button disabled={pending} onClick={() => run("out", "Clocked out.")}>
              {pending ? "Recording…" : "Clock out"}
            </Button>
          </>
        ) : null}
        {state === "break" ? (
          <Button
            disabled={pending}
            onClick={() => run("break_end", "Break ended.")}
          >
            {pending ? "Recording…" : "End break"}
          </Button>
        ) : null}
        {state === "done" ? (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => run("in", "Clocked in.")}
          >
            {pending ? "Recording…" : "Clock in again"}
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Self clocking uses the current time.
      </p>
    </div>
  );
}
