"use client";

import Link from "next/link";
import { useActionState } from "react";

import { signInAction } from "@/lib/auth/actions";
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
} from "@/components/forms/form-message";
import { PasswordInput } from "@/components/forms/password-input";

export function LoginForm({ urlError }: { urlError?: string }) {
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(signInAction, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          Use the work account provided by your HR administrator.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError
            message={
              failure?.message ??
              (urlError === "link_expired"
                ? "That link has expired. Sign in or request a new one."
                : undefined)
            }
          />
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
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              required
              aria-invalid={Boolean(failure?.fieldErrors?.password)}
            />
            <FieldErrors errors={failure?.fieldErrors?.password} />
          </div>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
