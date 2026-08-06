import { Callout } from "@/components/ui/callout";
import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { ReportForm } from "./report-form";

export const metadata: Metadata = { title: "Report a safety concern" };

const DESCRIPTION =
  "Anything unsafe, and anything that nearly went wrong. It takes about a minute and you can do it without giving your name.";

/**
 * The reporting page.
 *
 * `safety.report` is held by every employee role, so this is the one safety
 * page the whole workforce can reach. Everything about it is arranged to make
 * reporting cheap: a short form, an anonymous option offered before anything
 * else, and no wording that implies somebody is at fault.
 */
export default async function ReportSafetyConcernPage() {
  const ctx = await requirePermission(PERMISSIONS.SAFETY_REPORT);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Report a safety concern" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet, so there is nowhere to file this. Contact your administrator."
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Report a safety concern" description={DESCRIPTION} />

      {/* Informational, not a warning. Encouraging somebody to report a near
          miss must not look like a telling-off. */}
      <Callout tone="info" size="lg" className="mb-6">
        <p className="font-medium">Near misses are wanted here.</p>
        <p className="mt-0.5 opacity-90">
          A near miss is a warning that cost nothing. Reporting one is how a
          business finds out about a hazard before it hurts somebody, and a
          workplace that reports plenty of them is a safer one, not a worse one.
        </p>
      </Callout>

      <Card>
        <CardContent className="pt-6">
          <ReportForm
            companyId={activeCompany.id}
            companyName={activeCompany.name}
            canReadSafety={ctx.permissions.has(PERMISSIONS.SAFETY_READ)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
