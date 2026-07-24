"use client";

import { useTransition } from "react";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";

import { switchCompanyAction } from "@/lib/shell/actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface CompanyOption {
  id: string;
  name: string;
  code: string;
}

export function CompanySwitcher({
  companies,
  activeCompanyId,
}: {
  companies: CompanyOption[];
  activeCompanyId: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const active = companies.find((c) => c.id === activeCompanyId) ?? null;

  if (companies.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-56 justify-between gap-2"
          disabled={pending}
          aria-label="Switch company"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Building2 className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{active?.name ?? "Select company"}</span>
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Companies</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {companies.map((company) => (
          <DropdownMenuItem
            key={company.id}
            onSelect={() => {
              if (company.id === activeCompanyId) return;
              startTransition(async () => {
                const result = await switchCompanyAction(company.id);
                if (!result.ok) toast.error(result.message);
              });
            }}
          >
            <span className="flex-1 truncate">{company.name}</span>
            <span className="text-xs text-muted-foreground">{company.code}</span>
            {company.id === activeCompanyId ? (
              <Check className="size-4" aria-hidden />
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
