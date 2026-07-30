import { describe, expect, it } from "vitest";

import { toCsv, sanitiseParameters } from "@/domains/analytics/report-params";

/**
 * Phase 8 governance logic that lives in TypeScript rather than SQL.
 *
 * The database owns every figure. What this layer owns is narrower but still
 * worth testing: which parameters are allowed to reach a report function, and
 * whether an export faithfully represents what was on screen. A CSV that
 * mangles a name containing a comma is a quiet data-integrity problem that
 * surfaces months later in somebody else's spreadsheet.
 */

describe("report parameters", () => {
  it("keeps the declared parameters", () => {
    expect(
      sanitiseParameters({
        p_company: "22222222-2222-2222-2222-222222222211",
        p_as_of: "2026-07-29",
      }),
    ).toEqual({
      p_company: "22222222-2222-2222-2222-222222222211",
      p_as_of: "2026-07-29",
    });
  });

  it("drops anything not on the allow-list", () => {
    const out = sanitiseParameters({
      p_from: "2026-01-01",
      // A crafted query string must not reach the function.
      p_evil: "'; drop table employees; --",
      employee_id: "11111111-1111-1111-1111-111111111111",
    } as Record<string, string>);
    expect(out).toEqual({ p_from: "2026-01-01" });
    expect(Object.keys(out)).not.toContain("p_evil");
  });

  it("treats an empty filter as not set rather than as a value", () => {
    // Native form controls submit "" for an untouched date field. Passing that
    // through would filter to nothing rather than to everything.
    expect(sanitiseParameters({ p_from: "", p_to: "   " })).toEqual({});
  });

  it("coerces the day window and rejects nonsense", () => {
    expect(sanitiseParameters({ p_within_days: "90" })).toEqual({
      p_within_days: 90,
    });
    expect(sanitiseParameters({ p_within_days: "-5" })).toEqual({});
    expect(sanitiseParameters({ p_within_days: "99999" })).toEqual({});
    expect(sanitiseParameters({ p_within_days: "abc" })).toEqual({});
  });

  it("accepts zero days, which is a real question", () => {
    // "Expiring within 0 days" means "already expired", not "unset".
    expect(sanitiseParameters({ p_within_days: "0" })).toEqual({
      p_within_days: 0,
    });
  });
});

describe("CSV export", () => {
  it("writes a header from the column names", () => {
    const csv = toCsv(["employee_number", "employee_name"], []);
    // The leading ﻿ is a UTF-8 byte order mark, added deliberately: Excel
    // on Windows assumes the system code page without one, so a name carrying
    // a diacritic arrives mangled. Callers that need the bytes without it pass
    // `{ bom: false }`.
    expect(csv).toBe("﻿employee number,employee name");
    expect(toCsv(["employee_number"], [], { bom: false })).toBe(
      "employee number",
    );
  });

  it("quotes a value containing a comma", () => {
    const csv = toCsv(["name"], [{ name: "Ncube, Sibongile" }]);
    expect(csv.split("\r\n")[1]).toBe('"Ncube, Sibongile"');
  });

  it("doubles an embedded quote so the field survives a round trip", () => {
    const csv = toCsv(["note"], [{ note: 'He said "no"' }]);
    expect(csv.split("\r\n")[1]).toBe('"He said ""no"""');
  });

  it("quotes a value containing a newline", () => {
    const csv = toCsv(["note"], [{ note: "line one\nline two" }]);
    expect(csv).toContain('"line one\nline two"');
  });

  it("writes an empty field for null rather than the word null", () => {
    const csv = toCsv(["a", "b"], [{ a: null, b: undefined }]);
    expect(csv.split("\r\n")[1]).toBe(",");
  });

  it("keeps columns aligned when a row is missing a key", () => {
    const csv = toCsv(["a", "b", "c"], [{ a: 1, c: 3 }]);
    expect(csv.split("\r\n")[1]).toBe("1,,3");
  });

  it("preserves a leading zero as written", () => {
    // Employee numbers and phone numbers lose meaning if they become integers.
    const csv = toCsv(["employee_number"], [{ employee_number: "ACA-0004" }]);
    expect(csv.split("\r\n")[1]).toBe("ACA-0004");
  });

  it("writes one line per row plus the header", () => {
    const rows = [{ a: 1 }, { a: 2 }, { a: 3 }];
    expect(toCsv(["a"], rows).split("\r\n")).toHaveLength(4);
  });
});
