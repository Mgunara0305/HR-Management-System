import { readFileSync } from "node:fs";
import { join } from "node:path";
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

describe("statuses inherited from the per-page maps", () => {
  it("keeps the attendance vocabulary meaningful rather than neutral", () => {
    expect(toneOf("present")).toBe("good");
    expect(toneOf("explained")).toBe("good");
    expect(toneOf("absent")).toBe("critical");
    for (const s of [
      "detected",
      "exception",
      "awaiting_explanation",
      "missing_clock_in",
      "missing_clock_out",
    ]) {
      expect(toneOf(s), s).toBe("warn");
    }
  });

  it("treats review stages as in-flight, not as problems", () => {
    expect(toneOf("hr_review")).toBe("warn");
    expect(toneOf("manager_review")).toBe("warn");
  });

  it("never renders a death as a failure", () => {
    // A red badge with a cross against somebody who has died would be
    // indefensible. This is the one mapping worth a test of its own.
    expect(toneOf("deceased")).toBe("neutral");
    expect(toneOf("deceased")).not.toBe("critical");
  });

  it("treats probation, notice and retirement as states, not verdicts", () => {
    // Amber with a clock reads as "overdue". These are just where somebody is.
    expect(toneOf("probation")).toBe("info");
    expect(toneOf("notice")).toBe("info");
    expect(toneOf("retired")).toBe("neutral");
  });

  it("covers every status the replaced page-level maps used", () => {
    // If a sweep removes a local map, nothing it encoded should silently
    // become neutral. This is the guard for that.
    const inherited = [
      "absent", "active", "applied", "approved", "archived",
      "awaiting_explanation", "cancelled", "deceased", "detected", "draft",
      "exception", "expired", "explained", "hr_review", "late",
      "manager_review", "missing_clock_in", "missing_clock_out", "notice",
      "on_leave", "pending", "present", "probation", "published", "rejected",
      "renewed", "retired", "suspended", "terminated", "unauthorised_absence",
    ];
    const stillNeutral = inherited.filter((s) => toneOf(s) === "neutral");
    // Only the four that are genuinely neutral by intent.
    expect(stillNeutral.sort()).toEqual(
      ["archived", "cancelled", "deceased", "draft", "retired"].sort(),
    );
  });

  /**
   * The `filled` variant paired the ink with a literal white, which reads at
   * about 5:1 in light mode and 2.03–2.84:1 in dark, where the ink inverts to
   * a light colour. It shipped that way because it was contrast-checked in one
   * theme only.
   *
   * Pairing ink with its own surface token is correct by construction in both
   * themes. A literal colour here is the failure mode, so that is what this
   * guards — the measured ratios live in the accessibility report.
   */
  it("does not pair the filled variant with a literal colour", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/ui/status-badge.tsx"),
      "utf8",
    ).replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");

    expect(src).toContain("{ background: ink, color: surface }");
    expect(src).not.toMatch(/color:\s*"#[0-9a-fA-F]{3,8}"/);
    expect(src).not.toMatch(/color:\s*"(white|black)"/);
  });
});
