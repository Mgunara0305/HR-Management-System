"use client";

import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

/**
 * "N away" chip with a names-only popover. Leave types and reasons are
 * deliberately never shown for other people.
 */
export function AwayPopover({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex w-fit items-center rounded bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground hover:bg-secondary/80"
        >
          {names.length} away
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56" align="start">
        <PopoverHeader>
          <PopoverTitle>Away on leave</PopoverTitle>
        </PopoverHeader>
        <ul className="grid gap-1 text-sm">
          {names.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
