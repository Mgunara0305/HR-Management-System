import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getServerSupabase } from "@/lib/database/server";
import { SetPasswordForm } from "@/components/forms/set-password-form";

export const metadata: Metadata = { title: "Welcome" };

/** Invite acceptance: the invited user lands here to set a first password. */
export default async function WelcomePage() {
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?error=link_expired");

  return (
    <SetPasswordForm
      title="Welcome to IHRMS"
      description="Your account has been created. Set a password to finish activating it."
    />
  );
}
