"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

/**
 * Opens the print dialogue once the page has rendered, and leaves a button for
 * the second attempt — somebody who cancels the dialogue to change the paper
 * size should not have to reload to get it back.
 *
 * The `print:hidden` class keeps the button off the paper.
 */
export function PrintTrigger() {
  useEffect(() => {
    // A frame's delay so the table is laid out before the dialogue measures it;
    // printing mid-layout produces a first page with no rows on it.
    const id = window.setTimeout(() => window.print(), 250);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="mb-4 flex justify-end gap-2 print:hidden">
      <Button variant="outline" onClick={() => window.close()}>
        Close
      </Button>
      <Button onClick={() => window.print()}>Print</Button>
    </div>
  );
}
