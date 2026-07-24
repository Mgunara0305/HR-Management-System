"use client";

import { useActionState } from "react";
import { toast } from "sonner";
import { useEffect } from "react";

import type { ActionResult } from "@/lib/errors";
import type {
  NotificationPreferenceRow,
  ProfileRow,
} from "@/lib/database/types";
import {
  saveNotificationPreferencesAction,
  updateOwnProfileAction,
} from "@/domains/profile/actions";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_LABELS,
} from "@/domains/profile/constants";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldErrors, FormError } from "@/components/forms/form-message";

export function ProfileForm({ profile }: { profile: ProfileRow }) {
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateOwnProfileAction, undefined);

  useEffect(() => {
    if (state?.ok) toast.success("Profile updated.");
  }, [state]);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">My details</CardTitle>
        <CardDescription>
          Your work email is managed by your administrator.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid max-w-lg gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="profile-email">Email</Label>
            <Input id="profile-email" value={profile.email} disabled readOnly />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="profile-name">Full name</Label>
            <Input
              id="profile-name"
              name="full_name"
              required
              defaultValue={profile.full_name}
            />
            <FieldErrors errors={failure?.fieldErrors?.full_name} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="profile-phone">Phone</Label>
            <Input
              id="profile-phone"
              name="phone"
              defaultValue={profile.phone ?? ""}
            />
            <FieldErrors errors={failure?.fieldErrors?.phone} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="profile-timezone">Timezone</Label>
            <Input
              id="profile-timezone"
              name="timezone"
              required
              defaultValue={profile.timezone}
            />
            <FieldErrors errors={failure?.fieldErrors?.timezone} />
          </div>
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function NotificationPreferencesForm({
  preferences,
}: {
  preferences: NotificationPreferenceRow[];
}) {
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(saveNotificationPreferencesAction, undefined);

  useEffect(() => {
    if (state?.ok) toast.success("Notification preferences saved.");
    if (state && !state.ok) toast.error(state.message);
  }, [state]);

  const prefFor = (category: string) =>
    preferences.find((p) => p.category === category);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Notification preferences</CardTitle>
        <CardDescription>
          In-app notifications always show in the notification centre; email
          delivery requires the email integration to be configured by an
          administrator.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid max-w-lg gap-4">
          <div className="overflow-hidden rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">Category</th>
                  <th className="px-4 py-2 text-center font-medium">In-app</th>
                  <th className="px-4 py-2 text-center font-medium">Email</th>
                </tr>
              </thead>
              <tbody>
                {NOTIFICATION_CATEGORIES.map((category) => {
                  const pref = prefFor(category);
                  return (
                    <tr key={category} className="border-t">
                      <td className="px-4 py-2">
                        {NOTIFICATION_CATEGORY_LABELS[category]}
                      </td>
                      <td className="px-4 py-2 text-center">
                        <input
                          type="checkbox"
                          name={`${category}.in_app`}
                          defaultChecked={pref?.in_app ?? true}
                          className="size-4 accent-primary"
                          aria-label={`In-app notifications for ${category}`}
                        />
                      </td>
                      <td className="px-4 py-2 text-center">
                        <input
                          type="checkbox"
                          name={`${category}.email`}
                          defaultChecked={pref?.email ?? false}
                          className="size-4 accent-primary"
                          aria-label={`Email notifications for ${category}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save preferences"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
