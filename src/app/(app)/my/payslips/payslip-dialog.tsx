"use client";

import { useState } from "react";
import { Printer } from "lucide-react";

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
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
} from "./payslip-format";

/**
 * Print rules. The employee prints (or saves as PDF) straight from the
 * dialog, so everything except the payslip body is hidden and the dialog is
 * lifted out of its centred, scrollable box for the printed page.
 */
const PRINT_CSS = `
@media print {
  @page { margin: 14mm; }
  html, body { height: auto !important; background: #fff !important; }
  body * { visibility: hidden !important; }
  #payslip-print-area,
  #payslip-print-area * {
    visibility: visible !important;
    color: #000 !important;
    background: transparent !important;
    border-color: #d4d4d4 !important;
    box-shadow: none !important;
  }
  [data-slot="dialog-overlay"],
  [data-slot="dialog-close"],
  [data-print-hide] { display: none !important; }
  [data-slot="dialog-content"] {
    position: absolute !important;
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    max-width: none !important;
    max-height: none !important;
    overflow: visible !important;
    transform: none !important;
    padding: 0 !important;
    background: #fff !important;
    box-shadow: none !important;
  }
  #payslip-print-area section { break-inside: avoid; }
}
`;

export interface PayslipLine {
  id: string;
  code: string;
  description: string;
  quantity: number | null;
  rate: number | null;
  amount: number;
}

export interface PayslipView {
  id: string;
  payslipNumber: string;
  periodCode: string;
  periodName: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  paymentDate: string | null;
  publishedAt: string | null;
  currency: string;
  companyName: string;
  employeeName: string;
  employeeNumber: string | null;
  jobTitle: string | null;
  bankName: string | null;
  bankAccountMasked: string | null;
  gross: number;
  taxableGross: number;
  totalDeductions: number;
  netPay: number;
  ytdGross: number;
  ytdTaxable: number;
  ytdNet: number;
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  employerContributions: PayslipLine[];
}

function HeaderFact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm break-words">{children}</dd>
    </div>
  );
}

function LineTable({
  title,
  lines,
  currency,
  showQuantity,
  emptyLabel,
  note,
}: {
  title: string;
  lines: PayslipLine[];
  currency: string;
  showQuantity: boolean;
  emptyLabel: string;
  note?: string;
}) {
  const total = lines.reduce((sum, line) => sum + line.amount, 0);

  return (
    <section className="rounded-lg border">
      <div className="border-b px-4 py-2.5">
        <h3 className="text-sm font-medium">{title}</h3>
        {note ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
        ) : null}
      </div>
      {lines.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-medium">
                  Code
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Description
                </th>
                {showQuantity ? (
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Quantity / rate
                  </th>
                ) : null}
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const quantity = formatQuantity(line.quantity);
                const rate = formatQuantity(line.rate);
                return (
                  <tr key={line.id} className="border-b last:border-b-0">
                    <td className="px-4 py-2 font-mono text-xs whitespace-nowrap">
                      {line.code}
                    </td>
                    <td className="px-4 py-2">{line.description}</td>
                    {showQuantity ? (
                      <td className="px-4 py-2 text-right whitespace-nowrap text-muted-foreground">
                        {quantity && rate
                          ? `${quantity} × ${formatMoney(line.rate, currency)}`
                          : (quantity ??
                            (rate
                              ? formatMoney(line.rate, currency)
                              : "—"))}
                      </td>
                    ) : null}
                    <td className="px-4 py-2 text-right font-medium whitespace-nowrap tabular-nums">
                      {formatMoney(line.amount, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/40">
                <td
                  className="px-4 py-2 text-xs font-medium"
                  colSpan={showQuantity ? 3 : 2}
                >
                  Total {title.toLowerCase()}
                </td>
                <td className="px-4 py-2 text-right font-semibold whitespace-nowrap tabular-nums">
                  {formatMoney(total, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

function TotalRow({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className={muted ? "text-sm text-muted-foreground" : "text-sm"}>
        {label}
      </span>
      <span className="text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}

export function PayslipDialog({ payslip }: { payslip: PayslipView }) {
  const [open, setOpen] = useState(false);

  const periodLabel = payslip.periodName
    ? `${payslip.periodName} (${payslip.periodCode})`
    : payslip.periodCode;
  const periodRange =
    payslip.periodStart && payslip.periodEnd
      ? `${formatDate(payslip.periodStart)} – ${formatDate(payslip.periodEnd)}`
      : "—";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          View payslip
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <style>{PRINT_CSS}</style>
        <DialogHeader data-print-hide>
          <DialogTitle>Payslip {payslip.payslipNumber}</DialogTitle>
          <DialogDescription>
            {periodLabel} · published {formatDateTime(payslip.publishedAt)}
          </DialogDescription>
        </DialogHeader>

        <div id="payslip-print-area" className="grid gap-4">
          <header className="grid gap-4 rounded-lg border p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="text-[11px] tracking-wide text-muted-foreground uppercase">
                  Employer
                </p>
                <p className="text-base font-semibold">{payslip.companyName}</p>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                  Payslip {payslip.payslipNumber}
                </p>
              </div>
              <div className="min-w-0 sm:text-right">
                <p className="text-[11px] tracking-wide text-muted-foreground uppercase">
                  Employee
                </p>
                <p className="text-base font-semibold">
                  {payslip.employeeName}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {payslip.employeeNumber ?? "No employee number"}
                  {payslip.jobTitle ? ` · ${payslip.jobTitle}` : ""}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-3 sm:grid-cols-4">
              <HeaderFact label="Period">{periodLabel}</HeaderFact>
              <HeaderFact label="Period dates">{periodRange}</HeaderFact>
              <HeaderFact label="Payment date">
                {formatDate(payslip.paymentDate)}
              </HeaderFact>
              <HeaderFact label="Paid to">
                {payslip.bankAccountMasked ? (
                  <span className="font-mono text-xs">
                    {payslip.bankName ? `${payslip.bankName} ` : ""}
                    {payslip.bankAccountMasked}
                  </span>
                ) : (
                  "Not recorded"
                )}
              </HeaderFact>
            </dl>
          </header>

          <LineTable
            title="Earnings"
            lines={payslip.earnings}
            currency={payslip.currency}
            showQuantity
            emptyLabel="No earnings were recorded for this period."
          />

          <LineTable
            title="Deductions"
            lines={payslip.deductions}
            currency={payslip.currency}
            showQuantity={false}
            emptyLabel="No deductions were taken this period."
          />

          <LineTable
            title="Employer contributions"
            lines={payslip.employerContributions}
            currency={payslip.currency}
            showQuantity={false}
            emptyLabel="No employer contributions were recorded for this period."
            note="Information only — these amounts are paid by the employer and are not deducted from you."
          />

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border p-4">
              <h3 className="mb-1 text-sm font-medium">This period</h3>
              <div className="divide-y">
                <TotalRow
                  label="Gross"
                  value={formatMoney(payslip.gross, payslip.currency)}
                />
                <TotalRow
                  label="Taxable gross"
                  value={formatMoney(payslip.taxableGross, payslip.currency)}
                  muted
                />
                <TotalRow
                  label="Total deductions"
                  value={`− ${formatMoney(payslip.totalDeductions, payslip.currency)}`}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t pt-3">
                <span className="text-xs font-semibold tracking-wide uppercase">
                  Net pay
                </span>
                <span className="text-2xl font-semibold tabular-nums">
                  {formatMoney(payslip.netPay, payslip.currency)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border p-4">
              <h3 className="mb-1 text-sm font-medium">Year to date</h3>
              <div className="divide-y">
                <TotalRow
                  label="Gross to date"
                  value={formatMoney(payslip.ytdGross, payslip.currency)}
                />
                <TotalRow
                  label="Taxable gross to date"
                  value={formatMoney(payslip.ytdTaxable, payslip.currency)}
                  muted
                />
                <TotalRow
                  label="Net pay to date"
                  value={formatMoney(payslip.ytdNet, payslip.currency)}
                />
              </div>
              <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                Year-to-date figures cover the current tax year up to and
                including this payslip.
              </p>
            </div>
          </section>

          <p className="text-xs text-muted-foreground">
            This payslip is a record of pay for the period shown. If anything
            looks wrong, contact HR or payroll before the next pay run.
          </p>
        </div>

        <DialogFooter data-print-hide>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden />
            Print / save as PDF
          </Button>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
