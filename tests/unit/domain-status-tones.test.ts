import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  actionStatusStyle,
  stageStyle,
  statusStyle,
} from "@/domains/grievances/format";
import { reportStatusStyle } from "@/domains/whistleblowing/format";

/**
 * The domain `format.ts` modules used to style their badges with literal
 * Tailwind palette classes — `bg-emerald-600 text-white dark:bg-emerald-700`
 * and so on. Those are fixed colours: they ignore the theme, and they were
 * never put through the contrast and colour-vision checks that the reserved
 * `--status-*` pairs were.
 *
 * Converting a module means replacing those classes with a `StatusTone`. This
 * file guards the two that have been converted, and measures the rest so the
 * remaining work is a number rather than an impression.
 */

const DOMAINS = join(process.cwd(), "src", "domains");
const CONVERTED = ["grievances", "whistleblowing"];
const PALETTE =
  /\b(?:bg|text|border)-(?:amber|emerald|rose|sky|violet|slate|red|green|blue|orange|teal|indigo)-\d{2,3}\b/g;

function formatModules(): string[] {
  return readdirSync(DOMAINS).filter((name) => {
    try {
      readFileSync(join(DOMAINS, name, "format.ts"));
      return true;
    } catch {
      return false;
    }
  });
}

describe("converted domain format modules", () => {
  it.each(CONVERTED)("%s carries no hardcoded palette colour", (domain) => {
    const source = readFileSync(join(DOMAINS, domain, "format.ts"), "utf8");
    // The doc comment naming the old classes is prose, not styling.
    const code = source.replace(/\/\*\*[\s\S]*?\*\//g, "");
    expect(code.match(PALETTE)).toBeNull();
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

  /**
   * A grievance that was heard and not upheld is the procedure working. Red
   * with a cross would read as a rebuke to the person who raised it.
   */
  it("does not mark `not_upheld` as a failure", () => {
    expect(statusStyle("not_upheld").tone).toBe("neutral");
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

  it("falls back to neutral for an unknown value", () => {
    expect(statusStyle("something_new").tone).toBe("neutral");
    expect(statusStyle(null).label).toBe("—");
    expect(actionStatusStyle("completed").tone).toBe("good");
  });
});

describe("whistleblowing tones", () => {
  /**
   * This was green. A substantiated report means the wrongdoing was real, and
   * it is the gravest state on the register for whoever has to act on it.
   */
  it("does not present a substantiated report as a good outcome", () => {
    expect(reportStatusStyle("substantiated").tone).toBe("critical");
  });

  /**
   * Not proven is not a finding against the reporter. This register is read by
   * people who must not be discouraged from raising the next one.
   */
  it("keeps `unsubstantiated` neutral", () => {
    expect(reportStatusStyle("unsubstantiated").tone).toBe("neutral");
  });
});

/**
 * Not a failure — a count. Eight modules still hold palette classes, and this
 * asserts the number only goes down. Convert one, drop the number.
 */
describe("remaining conversions", () => {
  it("has eight unconverted format modules", () => {
    const unconverted = formatModules().filter((domain) => {
      const source = readFileSync(join(DOMAINS, domain, "format.ts"), "utf8");
      return PALETTE.test(source);
    });
    expect(unconverted.length).toBeLessThanOrEqual(8);
  });
});
