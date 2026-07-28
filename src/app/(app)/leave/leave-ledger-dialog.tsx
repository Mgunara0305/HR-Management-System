"use client";

import { useState } from "react";
import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatDate,
  humanise,
  signedAmount,
  TXN_LABELS,
} from "./leave-format";

export type LedgerRowView = {
  id: string;
  txnType: string;
  amount: number;
  effectiveDate: string;
  reason: string | null;
};

/** Read-only ledger viewer for one leave type. */
export function LeaveLedgerDialog({
  typeName,
  rows,
}: {
  typeName: string;
  rows: LedgerRowView[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <History className="size-4" aria-hidden />
          View transactions
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{typeName} — transactions</DialogTitle>
          <DialogDescription>
            Every movement on your balance, newest first. Credits show as
            positive, deductions as negative.
          </DialogDescription>
        </DialogHeader>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No transactions yet for {typeName}.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Effective</TableHead>
                  <TableHead>Transaction</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(row.effectiveDate)}
                    </TableCell>
                    <TableCell>
                      {TXN_LABELS[row.txnType] ?? humanise(row.txnType)}
                    </TableCell>
                    <TableCell
                      className={`text-right font-medium tabular-nums ${
                        row.amount > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : row.amount < 0
                            ? "text-destructive"
                            : ""
                      }`}
                    >
                      {signedAmount(row.amount)}
                    </TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground">
                      {row.reason ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
