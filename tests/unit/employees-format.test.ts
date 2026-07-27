import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "@/domains/employees/format";

describe("formatDate", () => {
  it("renders en-GB dates", () => {
    expect(formatDate("2026-07-25")).toMatch(/25 Jul 2026/);
  });

  it("dashes for empty and invalid values", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });
});

describe("formatDateTime", () => {
  it("includes the time component", () => {
    expect(formatDateTime("2026-07-25T13:45:00Z")).toMatch(/2026/);
    expect(formatDateTime("2026-07-25T13:45:00Z")).toMatch(/\d{2}:\d{2}/);
  });

  it("dashes for empty values", () => {
    expect(formatDateTime(null)).toBe("—");
  });
});
