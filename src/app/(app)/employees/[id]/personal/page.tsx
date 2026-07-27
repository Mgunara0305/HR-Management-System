import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Fact, FactGrid } from "../facts";
import {
  AddressDialog,
  DeleteAddressButton,
  DeleteContactButton,
  EditPersonalDialog,
  EmergencyContactDialog,
} from "./personal-forms";

export default async function EmployeePersonalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();

  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();
  const canManage = ctx.permissions.has(PERMISSIONS.EMPLOYEES_MANAGE);
  const isSelf = employee.profile_id === ctx.userId;
  const canSeeIdentity =
    isSelf || ctx.permissions.has(PERMISSIONS.EMPLOYEES_READ_IDENTITY);

  const [{ data: addresses }, { data: contacts }, { data: identity }] =
    await Promise.all([
      supabase
        .from("employee_addresses")
        .select("*")
        .eq("employee_id", id)
        .eq("is_current", true)
        .order("kind"),
      supabase
        .from("emergency_contacts")
        .select("*")
        .eq("employee_id", id)
        .order("priority")
        .order("full_name"),
      supabase
        .from("employee_identity_details")
        .select("*")
        .eq("employee_id", id)
        .maybeSingle(),
    ]);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Personal details</CardTitle>
          {canManage ? (
            <CardAction>
              <EditPersonalDialog employee={employee} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          <FactGrid>
            <Fact label="Title">{employee.title ?? "—"}</Fact>
            <Fact label="First name">{employee.first_name}</Fact>
            <Fact label="Middle names">{employee.middle_names ?? "—"}</Fact>
            <Fact label="Surname">{employee.surname}</Fact>
            <Fact label="Preferred name">{employee.preferred_name ?? "—"}</Fact>
            <Fact label="Previous surname">{employee.previous_surname ?? "—"}</Fact>
            <Fact label="Gender">{humanise(employee.gender)}</Fact>
            <Fact label="Date of birth">{formatDate(employee.date_of_birth)}</Fact>
            <Fact label="Nationality">{employee.nationality ?? "—"}</Fact>
            <Fact label="Marital status">{humanise(employee.marital_status)}</Fact>
          </FactGrid>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contact</CardTitle>
        </CardHeader>
        <CardContent>
          <FactGrid>
            <Fact label="Personal email">{employee.personal_email ?? "—"}</Fact>
            <Fact label="Work email">{employee.work_email ?? "—"}</Fact>
            <Fact label="Phone">{employee.phone ?? "—"}</Fact>
            <Fact label="Alternative phone">{employee.alt_phone ?? "—"}</Fact>
          </FactGrid>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Addresses</CardTitle>
          {canManage ? (
            <CardAction>
              <AddressDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(addresses ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No current address recorded.</p>
          ) : (
            <ul className="grid gap-3">
              {(addresses ?? []).map((a) => (
                <li
                  key={a.id}
                  className="flex items-start justify-between gap-3 rounded-md border px-3 py-2"
                >
                  <div className="text-sm">
                    <p className="font-medium capitalize">{a.kind}</p>
                    <p className="text-muted-foreground">
                      {[a.line1, a.line2, a.city, a.province, a.country_code]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 gap-1">
                      <AddressDialog employeeId={id} address={a} />
                      <DeleteAddressButton
                        addressId={a.id}
                        employeeId={id}
                        label={`${a.kind} address`}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Emergency contacts</CardTitle>
          {canManage ? (
            <CardAction>
              <EmergencyContactDialog employeeId={id} />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {(contacts ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No emergency contacts recorded.</p>
          ) : (
            <ul className="grid gap-3">
              {(contacts ?? []).map((c) => (
                <li
                  key={c.id}
                  className="flex items-start justify-between gap-3 rounded-md border px-3 py-2"
                >
                  <div className="text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {c.full_name}
                      {c.is_next_of_kin ? <Badge variant="secondary">Next of kin</Badge> : null}
                      <span className="text-xs font-normal text-muted-foreground">
                        Priority {c.priority}
                      </span>
                    </p>
                    <p className="text-muted-foreground">
                      {[c.relationship, c.phone, c.alt_phone, c.email]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 gap-1">
                      <EmergencyContactDialog employeeId={id} contact={c} />
                      <DeleteContactButton
                        contactId={c.id}
                        employeeId={id}
                        name={c.full_name}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Identity documents</CardTitle>
        </CardHeader>
        <CardContent>
          {identity ? (
            <FactGrid>
              <Fact label="National ID">{identity.national_id ?? "—"}</Fact>
              <Fact label="Passport number">{identity.passport_number ?? "—"}</Fact>
              <Fact label="Passport expiry">{formatDate(identity.passport_expiry)}</Fact>
              <Fact label="Driving licence">{identity.driving_licence_number ?? "—"}</Fact>
              <Fact label="Licence classes">{identity.driving_licence_classes ?? "—"}</Fact>
              <Fact label="Licence expiry">{formatDate(identity.driving_licence_expiry)}</Fact>
            </FactGrid>
          ) : canSeeIdentity ? (
            <p className="text-sm text-muted-foreground">No identity details recorded yet.</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Restricted — requires identity permission.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
