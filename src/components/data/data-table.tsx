import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shell/page-header";
import {
  buildTableHref,
  nextSortFor,
  pageInfo,
  type RawSearchParams,
  type TableParams,
} from "@/lib/table-params";
import { cn } from "@/lib/utils";

/**
 * One table, used everywhere, that stays a server component.
 *
 * Sorting and paging are links rather than click handlers, so a list page does
 * not need `"use client"` and does not ship its rows to the browser twice.
 * That matters here: several of these tables are over unbounded data, and
 * client-side sorting would mean downloading all of it.
 *
 * Built on the existing `ui/table` primitives rather than replacing them.
 *
 * On narrow screens the same rows render as stacked cards. §10 asks for that
 * explicitly, and it is the right call — a fifteen-column HR table forced into
 * a 375px viewport is unusable whether it scrolls sideways or not.
 */

export type Column<T> = {
  /** Stable key; also the sort key when `sortable` is set. */
  key: string;
  header: ReactNode;
  /** Cell contents. Keep it presentational — no fetching in here. */
  cell: (row: T) => ReactNode;
  /** Sortable columns must also be whitelisted in `parseTableParams`. */
  sortable?: boolean;
  align?: "left" | "right";
  /** Hide below `sm`. The card layout still shows it. */
  hideOnMobile?: boolean;
  /** Suppress the label in card layout — for avatars and action columns. */
  hideLabelInCard?: boolean;
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  params,
  searchParams,
  pathname,
  total,
  caption,
  emptyTitle = "Nothing to show",
  emptyDescription = "No records match the current filters.",
  emptyAction,
  rowHref,
  rowClassName,
  paramPrefix,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  params: TableParams;
  searchParams: RawSearchParams | undefined;
  pathname: string;
  /** Total across all pages, for the range label and paging controls. */
  total: number;
  /** Describes the table for screen readers. */
  caption: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  /**
   * Makes the whole mobile card a link.
   *
   * **Must not be set when any column renders a link or a button.** It wraps
   * the card in an `<a>`, and an anchor inside an anchor is invalid HTML — the
   * browser's parser splits it, so the DOM never matches what React rendered
   * and hydration fails with #418. That is exactly what happened on
   * `/employees`, which set this while its name column was already a link.
   *
   * When a column is already a link, leave this off: that column is the
   * affordance on mobile as well.
   */
  rowHref?: (row: T) => string;
  /**
   * Emphasis for a row that needs it — a claim waiting on a reviewer, a
   * competency that has lapsed. Applied to the card as well as the table row,
   * so the emphasis does not vanish on a phone.
   *
   * Colour only ever repeats something already written in the row. A tinted
   * row whose status column does not also say why would be invisible to
   * anybody who cannot see the tint.
   */
  rowClassName?: (row: T) => string | undefined;
  /** Namespaces this table's search parameters, so two tables can share a route. */
  paramPrefix?: string;
}) {
  const info = pageInfo(params, total);

  if (rows.length === 0) {
    return (
      <EmptyState title={emptyTitle} description={emptyDescription}>
        {emptyAction}
      </EmptyState>
    );
  }

  return (
    <div className="grid gap-3">
      {/* Desktop: a real table. */}
      <div className="hidden overflow-x-auto rounded-xl border sm:block">
        <Table>
          <caption className="sr-only">{caption}</caption>
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              {columns.map((c) => (
                <TableHead
                  key={c.key}
                  className={cn(
                    c.align === "right" && "text-right",
                    c.hideOnMobile && "hidden md:table-cell",
                  )}
                  aria-sort={
                    params.sort === c.key
                      ? params.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : c.sortable
                        ? "none"
                        : undefined
                  }
                >
                  {c.sortable ? (
                    <SortLink
                      column={c.key}
                      label={c.header}
                      params={params}
                      searchParams={searchParams}
                      pathname={pathname}
                      prefix={paramPrefix}
                    />
                  ) : (
                    c.header
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={rowKey(row)}
                className={cn("hover:bg-muted/40", rowClassName?.(row))}
              >
                {columns.map((c) => (
                  <TableCell
                    key={c.key}
                    className={cn(
                      c.align === "right" && "text-right",
                      c.hideOnMobile && "hidden md:table-cell",
                    )}
                  >
                    {c.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: the same rows as cards. */}
      <ul className="grid gap-2 sm:hidden">
        {rows.map((row) => {
          const href = rowHref?.(row);
          const body = (
            <dl className="grid gap-1.5">
              {columns.map((c) => (
                <div key={c.key} className="flex items-baseline justify-between gap-3">
                  {!c.hideLabelInCard && (
                    <dt className="shrink-0 text-xs text-muted-foreground">
                      {c.header}
                    </dt>
                  )}
                  <dd className={cn("text-sm", !c.hideLabelInCard && "text-right")}>
                    {c.cell(row)}
                  </dd>
                </div>
              ))}
            </dl>
          );
          return (
            <li
              key={rowKey(row)}
              className={cn(
                "rounded-xl border bg-card p-3 shadow-sm",
                rowClassName?.(row),
              )}
            >
              {href ? (
                <Link href={href} className="block">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>

      <Pagination
        info={info}
        searchParams={searchParams}
        pathname={pathname}
        prefix={paramPrefix}
      />
    </div>
  );
}

function SortLink({
  column,
  label,
  params,
  searchParams,
  pathname,
  prefix,
}: {
  column: string;
  label: ReactNode;
  params: TableParams;
  searchParams: RawSearchParams | undefined;
  pathname: string;
  prefix?: string;
}) {
  const next = nextSortFor(column, params);
  const isActive = params.sort === column;
  const Icon = !isActive
    ? ChevronsUpDown
    : params.direction === "asc"
      ? ArrowUp
      : ArrowDown;

  return (
    <Link
      href={buildTableHref(pathname, searchParams, { sort: next.sort, dir: next.dir }, prefix)}
      className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      // The header text alone would read as "Surname"; this says what the link
      // does, which is what a screen-reader user needs before activating it.
      aria-label={`Sort by ${typeof label === "string" ? label : column}, ${next.dir}ending`}
    >
      {label}
      <Icon
        className={cn("size-3.5", isActive ? "text-foreground" : "text-muted-foreground/60")}
        aria-hidden
      />
    </Link>
  );
}

function Pagination({
  info,
  searchParams,
  pathname,
  prefix,
}: {
  info: ReturnType<typeof pageInfo>;
  searchParams: RawSearchParams | undefined;
  pathname: string;
  prefix?: string;
}) {
  if (info.totalPages <= 1) {
    return (
      <p className="text-xs text-muted-foreground">
        {info.total} {info.total === 1 ? "record" : "records"}
      </p>
    );
  }
  return (
    <nav
      className="flex items-center justify-between gap-3"
      aria-label="Pagination"
    >
      <p className="text-xs text-muted-foreground tabular-nums">
        {info.from}–{info.to} of {info.total}
      </p>
      <div className="flex gap-2">
        <PageLink
          href={buildTableHref(pathname, searchParams, { page: info.page - 1 }, prefix)}
          disabled={!info.hasPrevious}
          label="Previous"
        />
        <PageLink
          href={buildTableHref(pathname, searchParams, { page: info.page + 1 }, prefix)}
          disabled={!info.hasNext}
          label="Next"
        />
      </div>
    </nav>
  );
}

function PageLink({
  href,
  disabled,
  label,
}: {
  href: string;
  disabled: boolean;
  label: string;
}) {
  const base =
    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors";
  // A disabled control is a span, not a dead link: a link that goes nowhere is
  // still focusable and still announced as a link.
  if (disabled) {
    return (
      <span className={cn(base, "cursor-not-allowed text-muted-foreground/50")} aria-disabled>
        {label}
      </span>
    );
  }
  return (
    <Link href={href} className={cn(base, "hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none")}>
      {label}
    </Link>
  );
}
