import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { availableTools } from "@/domains/assistant/queries";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shell/page-header";
import { AssistantConsole } from "./assistant-console";

export const metadata: Metadata = { title: "Assistant" };

export default async function AssistantPage() {
  await requirePermission(PERMISSIONS.AI_QUERY);

  const tools = await availableTools();

  return (
    <div>
      <PageHeader
        title="HR assistant"
        description="Answers questions about the areas you already have access to, and shows you where every figure came from."
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <AssistantConsole
          suggestions={tools.map((t) => t.name)}
          hasTools={tools.length > 0}
        />

        <aside className="space-y-6">
          <section>
            <h2 className="mb-2 text-sm font-medium">What it can reach</h2>
            {tools.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing at the moment — your access does not currently include
                any of the areas the assistant reports on.
              </p>
            ) : (
              <ul className="space-y-3">
                {tools.map((tool) => (
                  <li key={tool.code} className="rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium">{tool.name}</span>
                      <Badge variant="outline" className="shrink-0 text-xs">
                        {tool.dataCategory}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {tool.description}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              This list is computed from your own permissions. Somebody else
              signing in here would see a different one.
            </p>
          </section>

          <section className="rounded-lg border border-dashed p-3">
            <h2 className="mb-2 text-sm font-medium">What it will not do</h2>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li>
                Decide or recommend who should be dismissed, promoted or
                disciplined. Those decisions belong to people who are
                accountable for them.
              </li>
              <li>Rank named individuals by performance or absence.</li>
              <li>
                Discuss a person&rsquo;s pay, health, disciplinary record,
                grievance or whistleblowing involvement — those are not
                reachable by the assistant at all, for anyone.
              </li>
              <li>Give legal or medical opinions.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
