import "server-only";

import { cache } from "react";

import { getServerSupabase } from "@/lib/database/server";
import type { EmployeeRow } from "@/lib/database/types";

/**
 * Fetch a single employee row. RLS supplies the visibility boundary (self,
 * manager, or employees.read in the company). Cached per request so the
 * profile layout, metadata, and the active tab page share one query.
 */
export const getEmployeeProfile = cache(
  async (employeeId: string): Promise<EmployeeRow | null> => {
    const supabase = await getServerSupabase();
    const { data } = await supabase
      .from("employees")
      .select("*")
      .eq("id", employeeId)
      .maybeSingle();
    return data ?? null;
  },
);
