import { describe, expect, it } from "vitest";

import { humaniseStatus, toneOf } from "@/components/ui/status-badge";

describe("status tone mapping", () => {
  it("reads settled-well statuses as good", () => {
    for (const s of ["active", "approved", "completed", "succeeded", "paid"]) {
      expect(toneOf(s), s).toBe("good");
    }
  });

  it("reads in-flight statuses as a warning, not a failure", () => {
    // Pending is not bad news. Colouring it red trains people to ignore red.
    for (const s of ["pending", "submitted", "in_progress", "overdue"]) {
      expect(toneOf(s), s).toBe("warn");
    }
  });

  it("reads settled-badly statuses as critical", () => {
    for (const s of ["rejected", "failed", "expired", "terminated", "suspended"]) {
      expect(toneOf(s), s).toBe("critical");
    }
  });

  it("keeps cancelled and draft neutral rather than critical", () => {
    // Cancelled is a decision, not a failure, and draft has not been tried
    // yet. Both read as alarming if given the failure colour.
    expect(toneOf("cancelled")).toBe("neutral");
    expect(toneOf("draft")).toBe("neutral");
    expect(toneOf("archived")).toBe("neutral");
  });

  it("falls back to neutral for anything unrecognised", () => {
    // The safe direction: an unknown status should look unremarkable rather
    // than raise an alarm nobody can act on.
    expect(toneOf("some_new_state")).toBe("neutral");
    expect(toneOf("")).toBe("neutral");
  });

  it("is insensitive to case and to spaces instead of underscores", () => {
    expect(toneOf("In Progress")).toBe("warn");
    expect(toneOf("IN_PROGRESS")).toBe("warn");
    expect(toneOf("in progress")).toBe("warn");
  });

  it("renders sentence case, not Title Case or the raw value", () => {
    expect(humaniseStatus("in_progress")).toBe("In progress");
    expect(humaniseStatus("APPROVED")).toBe("Approved");
    expect(humaniseStatus("on_hold")).toBe("On hold");
  });
});
