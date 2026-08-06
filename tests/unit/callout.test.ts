import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * There were forty-seven hand-rolled callout banners before `Callout` existed,
 * written out longhand at every call site — twenty-eight different class
 * strings for one design intent, three different ambers, four paddings, and
 * several with no dark-mode ink at all.
 *
 * These tests keep them from coming back and pin the two decisions that a
 * mechanical conversion would have got wrong.
 */

const ROOT = process.cwd();

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "src/**/*.tsx"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter(Boolean);
}

/** A border and a background from the same fixed hue — the callout shape. */
const HAND_ROLLED =
  /border-(amber|emerald|sky|violet|rose|orange|teal|indigo)-\d{2,3}[^"']*bg-\1-\d{2,3}/;

describe("callouts go through the primitive", () => {
  it("has no hand-rolled banner left in the tree", () => {
    const offenders = sourceFiles().filter((rel) => {
      const src = readFileSync(join(ROOT, rel), "utf8");
      return HAND_ROLLED.test(src.replace(/\/\*\*[\s\S]*?\*\//g, ""));
    });
    expect(offenders).toEqual([]);
  });
});

describe("Callout", () => {
  const src = readFileSync(
    join(ROOT, "src/components/ui/callout.tsx"),
    "utf8",
  );

  /**
   * The stock `Alert` hardcodes `role="alert"`, an assertive live region. On a
   * banner that is part of the page at load that either announces nothing
   * useful or interrupts, which is why this is not built on it.
   */
  it("is not a live region unless asked", () => {
    expect(src).toContain('role={live ? "status" : undefined}');
    // The doc comment names `role="alert"` to explain what this avoids.
    expect(src.replace(/\/\*\*[\s\S]*?\*\//g, "")).not.toContain(
      'role="alert"',
    );
  });

  /**
   * Colour is never the only channel: greyscale printing, colour vision
   * deficiency and forced-colors mode all flatten it. There is no way to
   * render a Callout without an icon.
   */
  it("always renders an icon", () => {
    expect(src).toContain("const Icon = icon ?? ICON[tone]");
    expect(src).not.toMatch(/icon\s*===?\s*null/);
    expect(src).not.toContain("hideIcon");
  });

  it("takes its colours from the reserved status tokens", () => {
    expect(src).toContain("var(--status-${tone}-surface)");
    expect(src).toContain("var(--status-${tone})");
    // No fixed palette value anywhere in the component itself.
    expect(
      src
        .replace(/\/\*\*[\s\S]*?\*\//g, "")
        .match(/\b(?:bg|text|border)-(?:amber|emerald|sky|violet)-\d{2,3}\b/),
    ).toBeNull();
  });
});

describe("what the conversion must not have softened", () => {
  /**
   * The uncommissioned-rates notice on a payroll run is a commissioning
   * blocker, not a nudge. It was amber; it is critical now, and it keeps the
   * heavier border it had.
   */
  it("keeps the payroll disclaimer at critical", () => {
    const src = readFileSync(
      join(ROOT, "src/app/(app)/payroll/[id]/page.tsx"),
      "utf8",
    );
    expect(src).toContain(
      '<Callout tone="critical" size="lg" className="mb-4 border-2">',
    );
    expect(src).toContain("may not be paid, published to employees, or");
  });

  it("keeps the placeholder-rates warning on the configuration page", () => {
    const src = readFileSync(
      join(ROOT, "src/app/(app)/payroll/configuration/page.tsx"),
      "utf8",
    );
    expect(src).toContain('<Callout tone="critical" size="lg"');
    expect(src).toContain("Development placeholder rates");
  });

  /**
   * The anonymous whistleblowing receipt is shown once and cannot be
   * recovered by anyone, including the people handling the report.
   */
  it("keeps the one-time access code panel prominent", () => {
    const src = readFileSync(
      join(ROOT, "src/app/(app)/my/concerns/concern-forms.tsx"),
      "utf8",
    );
    expect(src).toContain("icon={KeyRound}");
    expect(src).toContain('className="border-2"');
    expect(src).toContain("Write these down before you leave this page");
  });
});
