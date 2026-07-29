"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  calculateSettlementAction,
  type SettlementTotals,
} from "@/domains/offboarding/actions";
import {
  PAYMENT_COMPONENTS,
  RECOVERY_COMPONENTS,
  formatMoney,
  plural,
  type SettlementComponentField,
} from "@/domains/offboarding/format";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";

export type ComponentValues = Record<SettlementComponentField, number>;

export interface WorksheetValues extends ComponentValues {
  currency_code: string;
  leave_days_paid: number;
  other_payments_note: string | null;
  other_deductions_note: string | null;
  calculation_note: string | null;
}

/**
 * The derived figures.
 *
 * They are shown, never edited and never added up here: `gross_payable`,
 * `total_deductions` and `net_payable` are produced by a database trigger from
 * the components, and what is displayed is what came back from the row after it
 * was written.
 */
function DerivedTotals({
  totals,
  currency,
  fresh,
}: {
  totals: Pick<
    SettlementTotals,
    "gross_payable" | "total_deductions" | "net_payable"
  > | null;
  currency: string;
  fresh: boolean;
}) {
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Derived by the database</p>
        <p className="text-xs text-muted-foreground">
          {totals === null
            ? "Nothing saved yet."
            : fresh
              ? "Read back from the row after saving."
              : "As last saved."}
        </p>
      </div>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border bg-background p-3">
          <dt className="text-xs text-muted-foreground">Gross payable</dt>
          <dd className="mt-0.5 text-base tabular-nums">
            {totals ? formatMoney(totals.gross_payable, currency) : "—"}
          </dd>
        </div>
        <div className="rounded-md border bg-background p-3">
          <dt className="text-xs text-muted-foreground">Total deductions</dt>
          <dd className="mt-0.5 text-base tabular-nums">
            {totals ? formatMoney(totals.total_deductions, currency) : "—"}
          </dd>
        </div>
        <div className="rounded-md border bg-background p-3">
          <dt className="text-xs text-muted-foreground">Net payable</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">
            {totals ? formatMoney(totals.net_payable, currency) : "—"}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        These three are not typed and not calculated on this page. The
        components are written, the trigger sums them, and the row is read back
        — so the figure the employee is paid comes from one place.
      </p>
    </div>
  );
}

/**
 * The settlement worksheet.
 *
 * Every component is entered separately. A blank field is zero: a heading left
 * empty is a statement that nothing is owed under it, not a missing value.
 */
export function SettlementWorksheet({
  caseId,
  values,
  savedTotals,
  defaultCurrency,
  mandatoryOpen,
}: {
  caseId: string;
  values: WorksheetValues | null;
  savedTotals: Pick<
    SettlementTotals,
    "gross_payable" | "total_deductions" | "net_payable"
  > | null;
  defaultCurrency: string;
  mandatoryOpen: number;
}) {
  const router = useRouter();

  const [state, formAction, pending] = useActionState<
    ActionResult<SettlementTotals> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await calculateSettlementAction(prev, formData);
    if (result.ok) {
      toast.success(
        `Settlement saved. Net payable ${formatMoney(
          result.data.net_payable,
          result.data.currency_code,
        )}.`,
      );
      router.refresh();
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const success = state && state.ok ? state.data : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  const amount = (name: SettlementComponentField): string =>
    values ? String(values[name]) : "0";

  const totals = success ?? savedTotals;
  const currency = success?.currency_code ?? values?.currency_code ?? defaultCurrency;

  return (
    <form action={formAction} className="grid gap-6" noValidate>
      <FormError message={failure?.message} />
      <input type="hidden" name="offboarding_id" value={caseId} />

      {mandatoryOpen > 0 ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {plural(mandatoryOpen, "mandatory clearance item")} still open. The
          worksheet can be filled in and saved, but the database will refuse to
          approve the final payment until they are cleared or waived with a
          reason.
        </p>
      ) : null}

      <div className="grid gap-2 sm:max-w-40">
        <Label htmlFor="settlement-currency">Currency</Label>
        <Input
          id="settlement-currency"
          name="currency_code"
          maxLength={3}
          required
          className="uppercase"
          defaultValue={values?.currency_code ?? defaultCurrency}
        />
        <FieldErrors errors={field("currency_code")} />
      </div>

      <section className="grid gap-3">
        <div>
          <h2 className="text-sm font-medium">Payments</h2>
          <p className="text-xs text-muted-foreground">
            What is owed to the employee. Leave a heading blank where nothing is
            owed under it.
          </p>
        </div>
        <div className="grid gap-4">
          {PAYMENT_COMPONENTS.map((component) => (
            <div key={component.field} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`settlement-${component.field}`}>
                  {component.label}
                </Label>
                <Input
                  id={`settlement-${component.field}`}
                  name={component.field}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  defaultValue={amount(component.field)}
                />
                <p className="text-xs text-muted-foreground">{component.help}</p>
                <FieldErrors errors={field(component.field)} />
              </div>

              {component.field === "leave_payment" ? (
                <div className="grid gap-2">
                  <Label htmlFor="settlement-leave-days">
                    Leave days being paid
                  </Label>
                  <Input
                    id="settlement-leave-days"
                    name="leave_days_paid"
                    type="number"
                    min={0}
                    step="0.01"
                    inputMode="decimal"
                    defaultValue={values ? String(values.leave_days_paid) : "0"}
                  />
                  <p className="text-xs text-muted-foreground">
                    Recorded alongside the payment so the employee can check the
                    rate for themselves.
                  </p>
                  <FieldErrors errors={field("leave_days_paid")} />
                </div>
              ) : null}

              {"noteField" in component ? (
                <div className="grid gap-2">
                  <Label htmlFor="settlement-other-payments-note">
                    What the other payment is for
                  </Label>
                  <Input
                    id="settlement-other-payments-note"
                    name="other_payments_note"
                    maxLength={500}
                    defaultValue={values?.other_payments_note ?? ""}
                  />
                  <p className="text-xs text-muted-foreground">
                    Required whenever the amount is above zero.
                  </p>
                  <FieldErrors errors={field("other_payments_note")} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-sm font-medium">Recoveries</h2>
          <p className="text-xs text-muted-foreground">
            What is being taken back out of the payment. Each of these should
            match something on the clearance list.
          </p>
        </div>
        <div className="grid gap-4">
          {RECOVERY_COMPONENTS.map((component) => (
            <div key={component.field} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`settlement-${component.field}`}>
                  {component.label}
                </Label>
                <Input
                  id={`settlement-${component.field}`}
                  name={component.field}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  defaultValue={amount(component.field)}
                />
                <p className="text-xs text-muted-foreground">{component.help}</p>
                <FieldErrors errors={field(component.field)} />
              </div>

              {"noteField" in component ? (
                <div className="grid gap-2">
                  <Label htmlFor="settlement-other-deductions-note">
                    What the other deduction is for
                  </Label>
                  <Input
                    id="settlement-other-deductions-note"
                    name="other_deductions_note"
                    maxLength={500}
                    defaultValue={values?.other_deductions_note ?? ""}
                  />
                  <p className="text-xs text-muted-foreground">
                    Required whenever the amount is above zero.
                  </p>
                  <FieldErrors errors={field("other_deductions_note")} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-2">
        <Label htmlFor="settlement-note">Calculation note (optional)</Label>
        <Textarea
          id="settlement-note"
          name="calculation_note"
          rows={3}
          maxLength={2000}
          defaultValue={values?.calculation_note ?? ""}
          placeholder="How these figures were arrived at — the rate used for leave, what the severance is based on."
        />
        <FieldErrors errors={field("calculation_note")} />
      </div>

      <DerivedTotals
        totals={totals}
        currency={currency}
        fresh={success !== undefined}
      />

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save and recalculate"}
        </Button>
      </div>
    </form>
  );
}
