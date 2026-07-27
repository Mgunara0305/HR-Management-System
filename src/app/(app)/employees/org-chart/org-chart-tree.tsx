"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";

import type { OrgChartNodeData } from "@/domains/employees/org-queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/**
 * Collapsible reporting tree. Receives a fully serialised forest from the
 * server component; expand/collapse state lives entirely on the client.
 */
export function OrgChartTree({ roots }: { roots: OrgChartNodeData[] }) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const toggle = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <ul className="grid gap-2" role="tree" aria-label="Organisation chart">
      {roots.map((node) => (
        <TreeNode
          key={node.id}
          node={node}
          collapsed={collapsed}
          onToggle={toggle}
        />
      ))}
    </ul>
  );
}

function TreeNode({
  node,
  collapsed,
  onToggle,
}: {
  node: OrgChartNodeData;
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(node.id);

  return (
    <li
      role="treeitem"
      aria-selected={false}
      aria-expanded={hasChildren ? !isCollapsed : undefined}
    >
      <div className="flex items-center gap-2 rounded-lg border bg-card p-3">
        {hasChildren ? (
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onToggle(node.id)}
            aria-label={`${isCollapsed ? "Expand" : "Collapse"} reports of ${node.name}`}
          >
            {isCollapsed ? (
              <ChevronRight className="size-3.5" aria-hidden />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden />
            )}
          </Button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/employees/${node.id}`}
              className="truncate text-sm font-medium hover:underline"
            >
              {node.name}
            </Link>
            {node.isActing ? <Badge variant="secondary">Acting</Badge> : null}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {node.jobTitle ?? "No job title"}
            {node.departmentName ? ` · ${node.departmentName}` : ""}
          </p>
        </div>
        {node.directReports > 0 ? (
          <Badge variant="outline" className="shrink-0">
            {node.directReports}{" "}
            {node.directReports === 1 ? "report" : "reports"}
          </Badge>
        ) : null}
      </div>

      {hasChildren && !isCollapsed ? (
        <ul
          className="mt-2 grid gap-2 border-l border-border pl-3 sm:ml-4 sm:pl-4"
          role="group"
        >
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              collapsed={collapsed}
              onToggle={onToggle}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
