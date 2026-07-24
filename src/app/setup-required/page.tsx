import type { Metadata } from "next";
import { ServerCrash } from "lucide-react";

export const metadata: Metadata = { title: "Setup required" };

/**
 * Shown when the deployment has no Supabase configuration. This is an
 * operational state page, not a placeholder: the application cannot serve
 * data until the environment is configured.
 */
export default function SetupRequiredPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
      <div className="w-full max-w-lg rounded-xl border bg-background p-8 shadow-sm">
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
          <ServerCrash className="size-5" aria-hidden />
        </div>
        <h1 className="text-lg font-semibold">Environment setup required</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This IHRMS deployment is not connected to a Supabase project yet. An
          administrator must:
        </p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Create a Supabase project and apply the migrations in{" "}
            <code className="rounded bg-muted px-1 py-0.5">supabase/migrations</code>.
          </li>
          <li>
            Copy <code className="rounded bg-muted px-1 py-0.5">.env.example</code> to{" "}
            <code className="rounded bg-muted px-1 py-0.5">.env.local</code> and set{" "}
            <code className="rounded bg-muted px-1 py-0.5">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
            and{" "}
            <code className="rounded bg-muted px-1 py-0.5">
              NEXT_PUBLIC_SUPABASE_ANON_KEY
            </code>
            .
          </li>
          <li>Restart the application.</li>
        </ol>
        <p className="mt-4 text-sm text-muted-foreground">
          See <code className="rounded bg-muted px-1 py-0.5">docs/14_DEPLOYMENT_RUNBOOK.md</code>{" "}
          for the full runbook.
        </p>
      </div>
    </main>
  );
}
