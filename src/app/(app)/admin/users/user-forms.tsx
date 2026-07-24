"use client";

import * as React from "react";
import { useActionState, useEffect, useState, useTransition } from "react";
import {
  KeyRound,
  ShieldPlus,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  assignRoleAction,
  grantCompanyScopeAction,
  inviteUserAction,
  removeRoleAction,
  revokeCompanyScopeAction,
  setUserActiveAction,
} from "@/domains/access/user-actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldErrors, FormError } from "@/components/forms/form-message";

export interface RoleOption {
  id: string;
  name: string;
}

export interface CompanyOption {
  id: string;
  code: string;
  name: string;
}

export interface UserSummary {
  id: string;
  fullName: string;
  isActive: boolean;
}

/** A user_roles row prepared for display, e.g. "Company HR Manager · ACME". */
export interface AssignedRoleItem {
  id: string;
  label: string;
}

/** A user_company_scopes row prepared for display. */
export interface ScopeItem {
  id: string;
  label: string;
}

/**
 * Plain native select styled to match the Input component. Used instead of
 * the Radix select so values submit through FormData without extra wiring.
 */
function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-8 w-full min-w-0 appearance-none rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 [&>option]:bg-popover [&>option]:text-popover-foreground",
        className,
      )}
      {...props}
    />
  );
}

function useCloseOnSuccess(
  state: ActionResult | undefined,
  setOpen: (open: boolean) => void,
  successMessage: string,
) {
  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      toast.success(successMessage);
    }
  }, [state, setOpen, successMessage]);
}

export function InviteUserDialog({
  roles,
  companies,
}: {
  roles: RoleOption[];
  companies: CompanyOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(inviteUserAction, undefined);
  useCloseOnSuccess(state, setOpen, "Invitation sent.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="size-4" aria-hidden />
          Invite user
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invite a user</DialogTitle>
          <DialogDescription>
            They receive an email invitation and set their own password.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="invite-name">Full name</Label>
            <Input id="invite-name" name="full_name" required />
            <FieldErrors errors={failure?.fieldErrors?.full_name} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="invite-email">Email</Label>
            <Input id="invite-email" name="email" type="email" required />
            <FieldErrors errors={failure?.fieldErrors?.email} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="invite-role">Role</Label>
            <NativeSelect id="invite-role" name="role_id" required defaultValue="">
              <option value="" disabled>
                Select a role…
              </option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={failure?.fieldErrors?.role_id} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="invite-company">Bind role to company</Label>
            <NativeSelect id="invite-company" name="company_id" defaultValue="">
              <option value="">Group-wide (no company binding)</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.code} — {company.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={failure?.fieldErrors?.company_id} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="invite-scope">Also grant company scope</Label>
            <NativeSelect
              id="invite-scope"
              name="grant_scope_company_id"
              defaultValue=""
            >
              <option value="">No additional scope</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.code} — {company.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors
              errors={failure?.fieldErrors?.grant_scope_company_id}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send invitation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AssignRoleDialog({
  user,
  roles,
  companies,
}: {
  user: UserSummary;
  roles: RoleOption[];
  companies: CompanyOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(assignRoleAction, undefined);
  useCloseOnSuccess(state, setOpen, "Role assigned.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Assign role to ${user.fullName}`}
        >
          <ShieldPlus className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign role</DialogTitle>
          <DialogDescription>{user.fullName}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="user_id" value={user.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor={`assign-role-${user.id}`}>Role</Label>
            <NativeSelect
              id={`assign-role-${user.id}`}
              name="role_id"
              required
              defaultValue=""
            >
              <option value="" disabled>
                Select a role…
              </option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={failure?.fieldErrors?.role_id} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`assign-company-${user.id}`}>
              Bind to company
            </Label>
            <NativeSelect
              id={`assign-company-${user.id}`}
              name="company_id"
              defaultValue=""
            >
              <option value="">Group-wide (no company binding)</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.code} — {company.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={failure?.fieldErrors?.company_id} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Assigning…" : "Assign role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ManageAccessDialog({
  user,
  assignedRoles,
  scopes,
  companies,
}: {
  user: UserSummary;
  assignedRoles: AssignedRoleItem[];
  scopes: ScopeItem[];
  companies: CompanyOption[];
}) {
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const [grantState, grantAction, grantPending] = useActionState<
    ActionResult | undefined,
    FormData
  >(grantCompanyScopeAction, undefined);
  useEffect(() => {
    if (grantState?.ok) toast.success("Company scope granted.");
  }, [grantState]);
  const grantFailure = grantState && !grantState.ok ? grantState : undefined;

  const runRowAction = (
    id: string,
    action: (id: string) => Promise<ActionResult>,
    successMessage: string,
  ) => {
    setPendingId(id);
    startTransition(async () => {
      const result = await action(id);
      setPendingId(null);
      if (result.ok) toast.success(successMessage);
      else toast.error(result.message);
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Manage access for ${user.fullName}`}
        >
          <KeyRound className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage access</DialogTitle>
          <DialogDescription>{user.fullName}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5">
          <section className="grid gap-2">
            <h3 className="text-sm font-medium">Roles</h3>
            {assignedRoles.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No roles assigned.
              </p>
            ) : (
              <ul className="grid gap-1">
                {assignedRoles.map((role) => (
                  <li
                    key={role.id}
                    className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-sm"
                  >
                    <span>{role.label}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove role ${role.label}`}
                      disabled={pendingId === role.id}
                      onClick={() =>
                        runRowAction(role.id, removeRoleAction, "Role removed.")
                      }
                    >
                      <X className="size-3" aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-medium">Company scopes</h3>
            {scopes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No company scopes granted.
              </p>
            ) : (
              <ul className="grid gap-1">
                {scopes.map((scope) => (
                  <li
                    key={scope.id}
                    className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-sm"
                  >
                    <span>{scope.label}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Revoke scope ${scope.label}`}
                      disabled={pendingId === scope.id}
                      onClick={() =>
                        runRowAction(
                          scope.id,
                          revokeCompanyScopeAction,
                          "Company scope revoked.",
                        )
                      }
                    >
                      <X className="size-3" aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <form action={grantAction} className="grid gap-2" noValidate>
              <input type="hidden" name="user_id" value={user.id} />
              <FormError message={grantFailure?.message} />
              <div className="flex items-end gap-2">
                <div className="grid flex-1 gap-2">
                  <Label htmlFor={`grant-scope-${user.id}`}>Grant scope</Label>
                  <NativeSelect
                    id={`grant-scope-${user.id}`}
                    name="company_id"
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      Select a company…
                    </option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.code} — {company.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <Button type="submit" variant="outline" disabled={grantPending}>
                  {grantPending ? "Granting…" : "Grant"}
                </Button>
              </div>
              <FieldErrors errors={grantFailure?.fieldErrors?.company_id} />
            </form>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ToggleActiveDialog({ user }: { user: UserSummary }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const deactivating = user.isActive;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${deactivating ? "Deactivate" : "Reactivate"} ${user.fullName}`}
        >
          {deactivating ? (
            <UserX className="size-4" aria-hidden />
          ) : (
            <UserCheck className="size-4" aria-hidden />
          )}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {deactivating ? "Deactivate account?" : "Reactivate account?"}
          </DialogTitle>
          <DialogDescription>
            {deactivating
              ? `${user.fullName} will lose access immediately. Their history is preserved and the account can be reactivated later.`
              : `${user.fullName} will regain access with their existing roles and scopes.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant={deactivating ? "destructive" : "default"}
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await setUserActiveAction(
                  user.id,
                  !user.isActive,
                );
                if (result.ok) {
                  toast.success(
                    deactivating ? "Account deactivated." : "Account reactivated.",
                  );
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Working…" : deactivating ? "Deactivate" : "Reactivate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
