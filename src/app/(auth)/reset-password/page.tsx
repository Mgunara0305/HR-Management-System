import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getServerSupabase } from "@/lib/database/server";
import { SetPasswordForm } from "@/components/forms/set-password-form";

export const metadata: Metadata = { title: "Set a new password" };

export default async function ResetPasswordPage() {
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?error=link_expired");

  return (
    <SetPasswordForm
      title="Set a new password"
      description="Choose a new password for your account."
    />
  );
}
