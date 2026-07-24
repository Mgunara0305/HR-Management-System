"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

import { getAccessContext } from "@/lib/permissions";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { ok, fail, toActionResult, type ActionResult } from "@/lib/errors";

/** Switch the active company; only companies visible to the user are valid. */
export async function switchCompanyAction(
  companyId: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    if (!ctx.companies.some((c) => c.id === companyId)) {
      return fail("FORBIDDEN", "You do not have access to that company.");
    }
    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_COMPANY_COOKIE, companyId, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Mark one notification as read (own notifications only, enforced by RLS). */
export async function markNotificationReadAction(
  notificationId: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", notificationId)
      .eq("is_read", false);
    if (error) return fail("INTERNAL_ERROR", "Could not update notification.");
    revalidatePath("/notifications");
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Mark all of the caller's notifications as read. */
export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", ctx.userId)
      .eq("is_read", false);
    if (error) return fail("INTERNAL_ERROR", "Could not update notifications.");
    revalidatePath("/notifications");
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
