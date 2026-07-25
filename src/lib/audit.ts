import "server-only";

import { headers } from "next/headers";

import { getServerSupabase } from "@/lib/database/server";
import type { Json } from "@/lib/database/types";
import { log } from "@/lib/logging";

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  companyId?: string | null;
  previousValues?: Json | null;
  newValues?: Json | null;
  reason?: string | null;
  approvalReference?: string | null;
}

/**
 * Record an immutable audit entry as the acting user. Values passed here are
 * stored in the audit table (which is itself access-restricted); callers must
 * not include raw national IDs, bank numbers, or medical/case narrative text.
 */
export async function writeAudit(entry: AuditEntry): Promise<void> {
  try {
    const supabase = await getServerSupabase();
    const headerList = await headers();
    const ip =
      headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;

    const { error } = await supabase.rpc("write_audit_entry", {
      p_action: entry.action,
      p_entity_type: entry.entityType,
      p_entity_id: entry.entityId ?? undefined,
      p_company_id: entry.companyId ?? undefined,
      p_previous_values: entry.previousValues ?? undefined,
      p_new_values: entry.newValues ?? undefined,
      p_reason: entry.reason ?? undefined,
      p_approval_reference: entry.approvalReference ?? undefined,
      p_ip_address: ip,
    });
    if (error) {
      log.error("audit.write_failed", { action: entry.action, error: error.message });
    }
  } catch (err) {
    log.error("audit.write_failed", {
      action: entry.action,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
}
