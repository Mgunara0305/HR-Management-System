"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  assignShiftAction,
  publishRosterAction,
} from "@/domains/attendance/actions";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { FormError } from "@/components/forms/form-message";

export interface GridEmployee {
  id: string;
  name: string;
  number: string | null;
}

export interface ShiftOption {
  id: string;
  label: string;
}

/** One roster cell: the live assignment plus any swapped-out history. */
export interface GridCell {
  /** Present when a live assignment exists; code null = rest day. */
  assigned?: { code: string | null };
  swapped?: { code: string | null }[];
}

/** Native <select> styled to match the shadcn Input (branch-forms exemplar). */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30 dark:*:bg-popover",
        className,
      )}
      {...props}
    />
  );
}

export function PublishRosterButton({
  rosterId,
  rosterName,
  published,
}: {
  rosterId: string;
  rosterName: string;
  published: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Send className="size-4" aria-hidden />
          {published ? "Re-publish" : "Publish"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {published ? "Re-publish roster?" : "Publish roster?"}
          </DialogTitle>
          <DialogDescription>
            {published
              ? `${rosterName} is already live — re-publishing creates a new version, re-validates every assignment, and notifies affected employees again.`
              : `${rosterName} will go live: assignments are validated against approved leave and inactive employees, and affected employees are notified.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await publishRosterAction(rosterId);
                if (result.ok) {
                  toast.success(
                    published ? "Roster re-published." : "Roster published.",
                  );
                  setOpen(false);
                  router.refresh();
                } else {
                  // Surfaces SQL validation errors, e.g. leave conflicts.
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Publishing…" : published ? "Re-publish" : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface SelectedCell {
  employeeId: string;
  employeeName: string;
  date: string;
}

function formatColumnDate(value: string): { day: string; date: string } {
  const d = new Date(`${value}T00:00:00`);
  return {
    day: d.toLocaleDateString("en-GB", { weekday: "short" }),
    date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
  };
}

function AssignShiftForm({
  rosterId,
  cell,
  shiftOptions,
  onDone,
}: {
  rosterId: string;
  cell: SelectedCell;
  shiftOptions: ShiftOption[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(assignShiftAction, undefined);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success("Shift assigned.");
      router.refresh();
      onDone();
    } else if (state.code === "CONFLICT") {
      toast.error(state.message);
    }
  }, [state, router, onDone]);

  const failure = state && !state.ok ? state : undefined;

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input type="hidden" name="roster_id" value={rosterId} />
      <input type="hidden" name="employee_id" value={cell.employeeId} />
      <input type="hidden" name="work_date" value={cell.date} />
      <FormError message={failure?.message} />
      <div className="grid gap-2">
        <Label htmlFor="assign-shift">Shift</Label>
        <NativeSelect id="assign-shift" name="shift_template_id" defaultValue="">
          <option value="">Rest day</option>
          {shiftOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Assigning…" : "Assign"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function RosterGrid({
  rosterId,
  employees,
  dates,
  cells,
  shiftOptions,
}: {
  rosterId: string;
  employees: GridEmployee[];
  dates: string[];
  cells: Record<string, GridCell>;
  shiftOptions: ShiftOption[];
}) {
  const [selected, setSelected] = useState<SelectedCell | null>(null);

  return (
    <>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="sticky left-0 z-10 bg-background px-3 py-2 text-left font-medium">
                Employee
              </th>
              {dates.map((d) => {
                const col = formatColumnDate(d);
                return (
                  <th key={d} className="px-2 py-2 text-center font-medium">
                    <div className="text-xs text-muted-foreground">{col.day}</div>
                    <div className="whitespace-nowrap">{col.date}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id} className="border-b last:border-b-0 hover:bg-muted/30">
                <td className="sticky left-0 z-10 max-w-48 truncate bg-background px-3 py-1.5 font-medium">
                  {e.name}
                  {e.number ? (
                    <span className="ml-1 font-mono text-xs text-muted-foreground">
                      {e.number}
                    </span>
                  ) : null}
                </td>
                {dates.map((d) => {
                  const cell = cells[`${e.id}|${d}`];
                  return (
                    <td key={d} className="px-1 py-1 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setSelected({
                            employeeId: e.id,
                            employeeName: e.name,
                            date: d,
                          })
                        }
                        className="min-h-8 w-full min-w-16 rounded-md px-1 py-1 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Assign shift for ${e.name} on ${d}`}
                      >
                        <span className="flex flex-col items-center gap-0.5">
                          {cell?.assigned ? (
                            cell.assigned.code ? (
                              <Badge className="font-mono">{cell.assigned.code}</Badge>
                            ) : (
                              <Badge variant="outline">Rest</Badge>
                            )
                          ) : null}
                          {(cell?.swapped ?? []).map((s, i) => (
                            <span
                              key={i}
                              className="font-mono text-xs text-muted-foreground line-through"
                              title="Swapped out"
                            >
                              {s.code ?? "Rest"}
                            </span>
                          ))}
                          {!cell?.assigned && !(cell?.swapped ?? []).length ? (
                            <span className="text-muted-foreground">—</span>
                          ) : null}
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle>Assign shift</DialogTitle>
                <DialogDescription>
                  {selected.employeeName} ·{" "}
                  {new Date(`${selected.date}T00:00:00`).toLocaleDateString("en-GB", {
                    weekday: "long",
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })}
                </DialogDescription>
              </DialogHeader>
              <AssignShiftForm
                key={`${selected.employeeId}|${selected.date}`}
                rosterId={rosterId}
                cell={selected}
                shiftOptions={shiftOptions}
                onDone={() => setSelected(null)}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
