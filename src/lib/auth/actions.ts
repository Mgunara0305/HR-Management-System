"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAdminSupabase } from "@/lib/database/admin";
import {
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import { publicEnv } from "@/lib/env";
import { log } from "@/lib/logging";
import { emailSchema, formDataToObject, parseOrThrow } from "@/lib/validation";

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});

const resetRequestSchema = z.object({ email: emailSchema });

const setPasswordSchema = z
  .object({
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .max(128, "Password is too long"),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

async function requestMeta(): Promise<{
  ip: string | undefined;
  userAgent: string | undefined;
}> {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined,
    userAgent: h.get("user-agent") ?? undefined,
  };
}

/** Best-effort recording of failed sign-ins (service role; no session exists). */
async function recordFailedLogin(email: string): Promise<void> {
  try {
    const admin = getAdminSupabase();
    const { ip, userAgent } = await requestMeta();
    await admin.from("login_history").insert({
      email,
      event: "login_failure",
      ip_address: ip,
      user_agent: userAgent,
    });
  } catch {
    // Service role not configured in this environment; skip silently.
  }
}

export async function signInAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  let input: z.infer<typeof signInSchema>;
  try {
    input = parseOrThrow(signInSchema, formDataToObject(formData));
  } catch (err) {
    return toActionResult(err);
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.user) {
    log.warn("auth.signin_failed", {
      status: error?.status,
      code: error?.code,
      name: error?.name,
      message: error?.message,
    });
    await recordFailedLogin(input.email);
    return fail("UNAUTHENTICATED", "Incorrect email or password.");
  }

  // Deactivated accounts cannot proceed even with valid credentials.
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active, must_reset_password")
    .eq("id", data.user.id)
    .single();

  if (!profile?.is_active) {
    await supabase.auth.signOut();
    log.warn("auth.inactive_login_blocked", { userId: data.user.id });
    return fail(
      "FORBIDDEN",
      "This account has been deactivated. Contact your administrator.",
    );
  }

  const { ip, userAgent } = await requestMeta();
  await supabase.rpc("record_login_event", {
    p_event: "login_success",
    p_ip_address: ip,
    p_user_agent: userAgent,
  });

  redirect(profile.must_reset_password ? "/reset-password" : "/dashboard");
}

export async function signOutAction(): Promise<void> {
  const supabase = await getServerSupabase();
  const { ip, userAgent } = await requestMeta();
  await supabase.rpc("record_login_event", {
    p_event: "logout",
    p_ip_address: ip,
    p_user_agent: userAgent,
  });
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordResetAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  let input: z.infer<typeof resetRequestSchema>;
  try {
    input = parseOrThrow(resetRequestSchema, formDataToObject(formData));
  } catch (err) {
    return toActionResult(err);
  }

  const supabase = await getServerSupabase();
  await supabase.auth.resetPasswordForEmail(input.email, {
    redirectTo: `${publicEnv.appUrl}/auth/confirm?next=/reset-password`,
  });

  // Always report success so the form cannot be used to probe for accounts.
  return ok(undefined);
}

export async function updatePasswordAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  let input: z.infer<typeof setPasswordSchema>;
  try {
    input = parseOrThrow(setPasswordSchema, formDataToObject(formData));
  } catch (err) {
    return toActionResult(err);
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return fail(
      "UNAUTHENTICATED",
      "Your reset link has expired. Request a new one.",
    );
  }

  const { error } = await supabase.auth.updateUser({
    password: input.password,
  });
  if (error) {
    return fail(
      "VALIDATION_ERROR",
      "That password cannot be used. Choose a different one.",
    );
  }

  await supabase
    .from("profiles")
    .update({ must_reset_password: false })
    .eq("id", user.id);

  const { ip, userAgent } = await requestMeta();
  await supabase.rpc("record_login_event", {
    p_event: "password_reset_completed",
    p_ip_address: ip,
    p_user_agent: userAgent,
  });

  redirect("/dashboard");
}
