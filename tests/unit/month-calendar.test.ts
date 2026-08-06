import { describe, expect, it } from "vitest";

import { BAND, bandOf } from "@/components/shell/month-calendar";

/**
 * The calendar's day-state mapping.
 *
 * Tested directly because it cannot be tested by loading the page: the
 * development database holds no attendance in the current month, so every day
 * renders unmarked. The mapping is the part that would be wrong silently.
 */
describe("attendance day bands", () => {
  it("treats being at work as present, including a partial day", () => {
    expect(bandOf("present")).toBe("present");
    expect(bandOf("partial")).toBe("present");
  });

  it("groups authorised time off together, holidays included", () => {
    for (const s of [
      "on_leave",
      "sick",
      "authorised_absence",
      "public_holiday",
      "rest_day",
    ]) {
      expect(bandOf(s), s).toBe("leave");
    }
  });

  it("keeps working-elsewhere apart from being off", () => {
    // Remote and travel are working days. Folding them into leave would
    // misreport somebody as absent when they were on a site visit.
    for (const s of ["remote", "travel", "training"]) {
      expect(bandOf(s), s).toBe("elsewhere");
    }
  });

  it("flags only the states that need attention", () => {
    for (const s of ["late", "absent", "unauthorised_absence", "suspended"]) {
      expect(bandOf(s), s).toBe("exception");
    }
  });

  it("does not flag sick leave as an exception", () => {
    // Sick leave is authorised absence. Colouring it the same as an
    // unauthorised one would be both wrong and unkind.
    expect(bandOf("sick")).not.toBe("exception");
  });

  it("leaves an unknown status unmarked rather than guessing", () => {
    expect(bandOf("some_future_status")).toBeUndefined();
  });

  it("gives every band a distinct letter, so colour is never alone", () => {
    const letters = Object.values(BAND).map((b) => b.letter);
    expect(new Set(letters).size).toBe(letters.length);
  });

  it("gives every band a label for the legend", () => {
    for (const [key, band] of Object.entries(BAND)) {
      expect(band.label, key).toBeTruthy();
      expect(band.colour, key).toMatch(/^var\(--chart-/);
    }
  });
});
