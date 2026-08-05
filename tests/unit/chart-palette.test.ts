import { describe, expect, it } from "vitest";

import {
  CATEGORICAL,
  CHART,
  MAX_CATEGORIES,
  NEEDS_SECOND_CHANNEL,
  SERIES,
  categorical,
  decorativeHue,
  needsSecondChannel,
} from "@/lib/charts/palette";

describe("chart palette", () => {
  it("resolves every hue through a CSS variable, so dark mode follows", () => {
    // Hard-coded hex in a component is how a palette drifts: it looks right in
    // light mode and is invisible in dark.
    for (const [name, value] of Object.entries(CHART)) {
      expect(value, name).toMatch(/^var\(--chart-[a-z]+\)$/);
    }
  });

  it("keeps slate out of the categorical order", () => {
    // Slate is reserved for neutral and inactive. Used as a series colour it
    // reads as "no data" — and it fails the chroma floor as a data hue.
    expect(CATEGORICAL).not.toContain("slate");
  });

  it("offers exactly the validated hues, no more", () => {
    expect(CATEGORICAL).toHaveLength(MAX_CATEGORIES);
    expect(new Set(CATEGORICAL).size).toBe(CATEGORICAL.length);
  });

  it("refuses to cycle when asked for more categories than were validated", () => {
    // Cycling is the failure this guards. A seventh series reusing the first
    // hue silently makes two different things look like the same thing.
    expect(() => categorical(MAX_CATEGORIES)).not.toThrow();
    expect(() => categorical(MAX_CATEGORIES + 1)).toThrow(/do not cycle/i);
  });

  it("assigns hues by position in the fixed order, not by call order", () => {
    // Colour must follow the entity. Asking for three then four must not
    // repaint the first three.
    expect(categorical(4).slice(0, 3)).toEqual(categorical(3));
  });

  it("maps every semantic series onto a real hue", () => {
    for (const [key, hue] of Object.entries(SERIES)) {
      expect(Object.keys(CHART), key).toContain(hue);
    }
  });

  it("flags amber against green as needing a second channel", () => {
    // ΔE 6.5 under protanopia — inside the 6–8 band, so legal only when a
    // legend or direct label carries the same distinction. "Completed against
    // overdue" is a chart this application wants, so this is not theoretical.
    expect(needsSecondChannel(["amber", "green"])).toBe(true);
  });

  it("does not flag pairs that are separable on colour alone", () => {
    expect(needsSecondChannel(["blue", "rose"])).toBe(false);
    expect(needsSecondChannel(["teal", "purple"])).toBe(false);
  });

  it("keeps hires and exits off the green/rose pairing", () => {
    // Measured at ΔE 2.7 under deuteranopia — a hard fail, well below the
    // floor. Hires are teal for that reason, not for taste.
    expect(SERIES.hires).toBe("teal");
    expect(SERIES.exits).toBe("rose");
    expect(needsSecondChannel([SERIES.hires, SERIES.exits])).toBe(false);
  });

  it("lists each risky pair once, in a stable direction", () => {
    for (const pair of NEEDS_SECOND_CHANNEL) {
      expect(pair).toHaveLength(2);
      expect(pair[0]).not.toBe(pair[1]);
    }
  });
});

describe("decorativeHue", () => {
  it("is stable for a position, so a card keeps its colour", () => {
    expect(decorativeHue(0)).toBe(decorativeHue(0));
    expect(decorativeHue(3)).toBe(decorativeHue(3));
  });

  it("varies across a row rather than repeating immediately", () => {
    const row = [0, 1, 2, 3].map(decorativeHue);
    expect(new Set(row).size).toBe(4);
  });

  it("cycles instead of throwing, unlike categorical()", () => {
    // The opposite rule to categorical() on purpose. A repeated hue in a chart
    // makes two things look alike; a repeated tile in a labelled row of eight
    // claims nothing.
    expect(() => decorativeHue(99)).not.toThrow();
    expect(decorativeHue(MAX_CATEGORIES)).toBe(decorativeHue(0));
  });

  it("never hands out slate, which reads as no-data", () => {
    for (let i = 0; i < 20; i++) expect(decorativeHue(i)).not.toBe("slate");
  });
});
