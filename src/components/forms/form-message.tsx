import { Callout } from "@/components/ui/callout";
import { AlertCircle } from "lucide-react";

import { cn } from "@/lib/utils";

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

export function FormSuccess({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    // `live`: this only ever renders after a form has been submitted, which is
    // the case a status region is actually for.
    <Callout tone="good" live>
      {message}
    </Callout>
  );
}

export function FieldErrors({
  errors,
  className,
}: {
  errors?: string[];
  className?: string;
}) {
  if (!errors?.length) return null;
  return (
    <p className={cn("text-sm text-destructive", className)} role="alert">
      {errors.join(". ")}
    </p>
  );
}
