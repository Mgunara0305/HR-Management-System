"use client";

import Link from "next/link";
import { useActionState } from "react";

import { requestPasswordResetAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/errors";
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
import {
  FieldErrors,
  FormError,
  FormSuccess,
} from "@/components/forms/form-message";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(requestPasswordResetAction, undefined);

  const failure = state && !state.ok ? state : undefined;
  const success = state?.ok ?? false;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reset your password</CardTitle>
        <CardDescription>
          Enter your work email. If an account exists, a reset link will be
          sent to it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {success ? (
          <div className="grid gap-4">
            <FormSuccess message="If that email belongs to an account, a reset link is on its way. Check your inbox." />
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@company.co.zw"
                aria-invalid={Boolean(failure?.fieldErrors?.email)}
              />
              <FieldErrors errors={failure?.fieldErrors?.email} />
            </div>
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Sending…" : "Send reset link"}
            </Button>
            <Button asChild variant="ghost" className="w-full">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
