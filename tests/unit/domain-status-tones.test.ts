import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  actionStatusStyle,
  stageStyle,
  statusStyle,
} from "@/domains/grievances/format";
import { reportStatusStyle } from "@/domains/whistleblowing/format";
import {
  appealStatusStyle,
  findingStyle,
  sanctionStatusStyle,
} from "@/domains/discipline/format";
import { priorityStyle } from "@/domains/helpdesk/format";
import { controlLevelStyle } from "@/app/(app)/safety/format";
import { applicationStatusStyle } from "@/app/(app)/recruitment/format";

/**
 * Every `format.ts` used to style its badges with literal Tailwind palette
 * classes — `bg-emerald-600 text-white dark:bg-emerald-700` and so on. Those
 * are fixed colours: they ignore the theme, and they were never put through
 * the contrast and colour-vision checks that the reserved `--status-*` pairs
 * were.
 *
 * All nineteen now carry a `StatusTone` instead. The first test is the one
 * that keeps it that way; the rest pin the judgement calls that a mechanical
 * conversion would have got wrong.
 */

const ROOT = process.cwd();
const PALETTE =
  /\b(?:bg|text|border)-(?:amber|emerald|rose|sky|violet|slate|red|green|blue|orange|teal|indigo)-\d{2,3}\b/g;

/** Every format module in the tree, not just the ones under src/domains. */
function formatModules(): string[] {
  return execFileSync("git", ["ls-files", "*format.ts"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter(Boolean);
}

describe("format modules carry tones, not palette classes", () => {
  const modules = formatModules();

  it("finds every format module, wherever it lives", () => {
    // The first sweep of this work globbed `src/domains/*/format.ts` and so
    // missed nine more under src/app — over a third of the palette classes in
    // the tree — plus two named `*-format.ts`. Hence the pathspec rather than
    // a directory listing, and hence a count that fails when one appears.
    expect(modules.length).toBe(21);
    expect(modules.filter((m) => m.includes("src/app")).length).toBe(11);
  });

  it.each(modules)("%s has no hardcoded palette colour", (rel) => {
    const source = readFileSync(join(ROOT, rel), "utf8");
    // Doc comments name the old classes to explain what was removed; that is
    // prose. Arbitrary values like `bg-[var(--status-warn-surface)]` are the
    // tokens themselves and do not match the palette pattern.
    const code = source.replace(/\/\*\*[\s\S]*?\*\//g, "");
    expect(code.match(PALETTE)).toBeNull();
  });
});

describe("the same word, different domains", () => {
  /**
   * The reason tones are declared per map rather than looked up by `toneOf`.
   * A shared map keyed on the word alone would have to pick one of these and
   * would be wrong on the other.
   */
  it("clears an employee in discipline and rejects a complaint in grievances", () => {
    expect(findingStyle("not_upheld").tone).toBe("good");
    expect(statusStyle("not_upheld").tone).toBe("neutral");
  });

  /** And it flips inside a single module. */
  it("reads `upheld` as critical on a finding and good on an appeal", () => {
    expect(findingStyle("upheld").tone).toBe("critical");
    expect(appealStatusStyle("upheld").tone).toBe("good");
  });

  /** `active` is good in the shared map and the opposite on a sanction. */
  it("does not treat a live disciplinary sanction as good news", () => {
    expect(sanctionStatusStyle("active").tone).toBe("warn");
  });
});

describe("judgement calls", () => {
  /**
   * This was green. A substantiated report means the wrongdoing was real, and
   * it is the gravest state on that register for whoever has to act on it.
   */
  it("does not present a substantiated report as a good outcome", () => {
    expect(reportStatusStyle("substantiated").tone).toBe("critical");
  });

  /**
   * Not proven is not a finding against the reporter, and this register is
   * read by people who must not be discouraged from raising the next one.
   */
  it("keeps `unsubstantiated` neutral", () => {
    expect(reportStatusStyle("unsubstantiated").tone).toBe("neutral");
  });

  /**
   * The recruitment domain already softened the wording to "Not selected".
   * A red cross against a person's application would undo that.
   */
  it("does not put a rejection colour on an unsuccessful applicant", () => {
    const rejected = applicationStatusStyle("rejected");
    expect(rejected.label).toBe("Not selected");
    expect(rejected.tone).toBe("neutral");
  });

  /**
   * The hierarchy of control runs strong to weak, and the old styling was not
   * monotonic — a weak control looked *less* concerning than a moderate one.
   */
  it("colours the hierarchy of control in the order it runs", () => {
    expect(controlLevelStyle("elimination").tone).toBe("good");
    expect(controlLevelStyle("administrative").tone).toBe("warn");
    expect(controlLevelStyle("ppe").tone).toBe("critical");
  });

  /** An ordinal scale gets four distinct tones, not two doubled up. */
  it("gives each helpdesk priority its own tone", () => {
    const tones = ["low", "normal", "high", "urgent"].map(
      (p) => priorityStyle(p).tone,
    );
    expect(new Set(tones).size).toBe(4);
  });
});

describe("grievance tones", () => {
  it("treats every live status as work owed to somebody", () => {
    for (const status of [
      "open",
      "acknowledged",
      "under_investigation",
      "meeting_held",
      "escalated",
    ]) {
      expect(statusStyle(status).tone).toBe("warn");
    }
  });

  it("keeps the domain's own wording", () => {
    expect(statusStyle("escalated").label).toBe("Escalated to appeal");
  });

  /** Stage is a place in the procedure, not a verdict. */
  it("gives informal and formal no judgement colour", () => {
    expect(stageStyle("informal").tone).toBe("neutral");
    expect(stageStyle("formal").tone).toBe("info");
    expect(stageStyle("appeal").tone).toBe("warn");
  });
});

describe("the resolved style", () => {
  /**
   * `{ status, label, tone }` is exactly StatusBadge's prop set, so a call
   * site is `<StatusBadge {...style} />` and cannot pair one status with
   * another's label. The raw status is also what lets the badge pick a more
   * specific icon for `draft`, `cancelled` and `withdrawn`.
   */
  it("carries the raw status through", () => {
    expect(statusStyle("resolved")).toEqual({
      status: "resolved",
      label: "Resolved",
      tone: "good",
    });
  });

  it("falls back to neutral for a value no map declares", () => {
    const unknown = statusStyle("something_new");
    expect(unknown.tone).toBe("neutral");
    expect(unknown.status).toBe("something_new");
    expect(statusStyle(null).label).toBe("—");
    expect(actionStatusStyle("completed").tone).toBe("good");
  });
});
