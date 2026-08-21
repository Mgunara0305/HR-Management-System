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
  parentCompanyId?: string | null;
}

/**
 * Order the list so each company sits under its parent, and record how deep it
 * is so the menu can indent it.
 *
 * A flat alphabetical list was fine for three companies. The group has
 * twenty-two across four levels, and "Ecomatt Butcheries" between "Ecomatt
 * Farm" and "Flora Gas" tells you nothing about which business it belongs to.
 *
 * Anything whose parent is not in the list is treated as a root. That is the
 * normal case, not an error: somebody scoped to Tarand Investments can see
 * Tarand and its five subsidiaries but not Ensign Holdings above it, so Tarand
 * is correctly their top level.
 */
function toTree(companies: CompanyOption[]): { company: CompanyOption; depth: number }[] {
  const present = new Set(companies.map((c) => c.id));
  const children = new Map<string | null, CompanyOption[]>();
  for (const c of companies) {
    const parent = c.parentCompanyId && present.has(c.parentCompanyId) ? c.parentCompanyId : null;
    const list = children.get(parent) ?? [];
    list.push(c);
    children.set(parent, list);
  }
  for (const list of children.values()) list.sort((a, b) => a.name.localeCompare(b.name));

  const out: { company: CompanyOption; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const company of children.get(parent) ?? []) {
      out.push({ company, depth });
      walk(company.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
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
  const tree = toTree(companies);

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
      <DropdownMenuContent align="start" className="max-h-[70vh] w-72 overflow-y-auto">
        <DropdownMenuLabel>Companies</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {tree.map(({ company, depth }) => (
          <DropdownMenuItem
            key={company.id}
            // Indentation is padding rather than a nested menu: a submenu would
            // put "everything under Tarand" behind a hover, and choosing the
            // parent is the common case, not a rare one.
            style={{ paddingLeft: `${0.5 + depth * 0.85}rem` }}
            onSelect={() => {
              if (company.id === activeCompanyId) return;
              startTransition(async () => {
                const result = await switchCompanyAction(company.id);
                if (!result.ok) toast.error(result.message);
              });
            }}
          >
            <span
              className={
                depth === 0 ? "flex-1 truncate font-medium" : "flex-1 truncate"
              }
            >
              {company.name}
            </span>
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
