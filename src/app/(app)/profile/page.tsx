import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import { PageHeader } from "@/components/shell/page-header";
import { NotificationPreferencesForm, ProfileForm } from "./profile-forms";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: preferences } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", ctx.userId);

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader
        title="My profile"
        description="Your personal details and notification preferences."
      />
      <ProfileForm profile={ctx.profile} />
      <NotificationPreferencesForm preferences={preferences ?? []} />
    </div>
  );
}
