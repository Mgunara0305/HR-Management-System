import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import type { Database, Tables } from "@/lib/database/database.types";

/**
 * Row aliases over the generated schema (ADR-006).
 *
 * These were hand-written while `database.types.ts` lagged the Phase 6
 * migrations. The generated file has caught up, so the shapes now come from
 * it and cannot drift from the database.
 */

export type DisciplinaryCaseRow = Tables<"disciplinary_cases">;
export type DisciplinaryAllegationRow = Tables<"disciplinary_allegations">;
export type DisciplinaryInvestigationRow = Tables<"disciplinary_investigations">;
export type InvestigationEvidenceRow = Tables<"investigation_evidence">;
export type DisciplinaryHearingRow = Tables<"disciplinary_hearings">;
export type SanctionTypeRow = Tables<"sanction_types">;
export type DisciplinarySanctionRow = Tables<"disciplinary_sanctions">;
export type DisciplinaryAppealRow = Tables<"disciplinary_appeals">;

/** Shapes returned by database functions, which have no generated row type. */
export type LiveSanctionRow = {
  sanction_id: string;
  sanction_name: string;
  severity_rank: number;
  issued_on: string;
  expires_on: string | null;
  days_remaining: number | null;
};

/** Retained for call sites that name the schema explicitly. */
export type DisciplineDatabase = Database;

/**
 * The request-scoped client. Still the signed-in user's client — row level
 * security applies exactly as it does everywhere else.
 */
export const getDisciplineSupabase = getServerSupabase;
