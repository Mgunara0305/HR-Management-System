import { describe, expect, it } from "vitest";

import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  buildTableHref,
  nextSortFor,
  pageInfo,
  parseTableParams,
  rangeFor,
} from "@/lib/table-params";

describe("parseTableParams", () => {
  it("falls back to sane defaults when nothing is supplied", () => {
    const p = parseTableParams(undefined);
    expect(p).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      query: "",
      sort: null,
      direction: "asc",
    });
  });

  it("drops a sort column that is not whitelisted", () => {
    // This value reaches an `order by`. Anything not explicitly allowed is
    // discarded rather than passed through.
    const p = parseTableParams(
      { sort: "salary; drop table employees" },
      { sortable: ["surname"] },
    );
    expect(p.sort).toBeNull();
  });

  it("accepts a whitelisted sort column", () => {
    const p = parseTableParams({ sort: "surname" }, { sortable: ["surname"] });
    expect(p.sort).toBe("surname");
  });

  it("survives hand-edited rubbish in every field", () => {
    const p = parseTableParams({ page: "-4", size: "abc", dir: "sideways" });
    expect(p.page).toBe(1);
    expect(p.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(p.direction).toBe("asc");
  });

  it("caps page size, so a URL cannot ask for the whole table", () => {
    expect(parseTableParams({ size: "100000" }).pageSize).toBe(MAX_PAGE_SIZE);
  });

  it("trims and bounds the search term", () => {
    expect(parseTableParams({ q: "  moyo  " }).query).toBe("moyo");
    expect(parseTableParams({ q: "x".repeat(500) }).query).toHaveLength(200);
  });

  it("takes the first value when a parameter is repeated", () => {
    expect(parseTableParams({ page: ["3", "9"] }).page).toBe(3);
  });
});

describe("rangeFor", () => {
  it("produces an inclusive, zero-based range", () => {
    expect(rangeFor(parseTableParams({}))).toEqual([0, DEFAULT_PAGE_SIZE - 1]);
    expect(rangeFor(parseTableParams({ page: "3", size: "10" }))).toEqual([20, 29]);
  });
});

describe("pageInfo", () => {
  it("reports 1-based positions for display", () => {
    const info = pageInfo(parseTableParams({ page: "2", size: "10" }), 34);
    expect(info).toMatchObject({ from: 11, to: 20, totalPages: 4, hasNext: true });
  });

  it("clamps a page beyond the end rather than showing nothing", () => {
    // Deleting rows can strand somebody on page 9 of 3.
    const info = pageInfo(parseTableParams({ page: "9", size: "10" }), 12);
    expect(info.page).toBe(2);
    expect(info.hasNext).toBe(false);
  });

  it("handles an empty table without dividing by zero", () => {
    const info = pageInfo(parseTableParams({}), 0);
    expect(info).toMatchObject({ from: 0, to: 0, totalPages: 1, hasNext: false });
  });
});

describe("buildTableHref", () => {
  it("keeps unrelated parameters", () => {
    const href = buildTableHref("/employees", { status: "active" }, { q: "moyo" });
    expect(href).toContain("status=active");
    expect(href).toContain("q=moyo");
  });

  it("resets to page one when a filter changes", () => {
    // Staying on page 7 of a two-page result reads as a broken table.
    const href = buildTableHref("/employees", { page: "7" }, { q: "moyo" });
    expect(href).not.toContain("page=");
  });

  it("keeps the page when paging is the change", () => {
    const href = buildTableHref("/employees", { q: "moyo" }, { page: 3 });
    expect(href).toContain("page=3");
    expect(href).toContain("q=moyo");
  });

  it("removes a parameter set to null", () => {
    const href = buildTableHref("/employees", { q: "moyo" }, { q: null });
    expect(href).toBe("/employees");
  });
});

describe("nextSortFor", () => {
  it("starts a new column ascending", () => {
    const p = parseTableParams({ sort: "surname", dir: "desc" }, { sortable: ["surname"] });
    expect(nextSortFor("hired", p)).toEqual({ sort: "hired", dir: "asc" });
  });

  it("flips direction on the column already sorted", () => {
    const p = parseTableParams({ sort: "surname" }, { sortable: ["surname"] });
    expect(nextSortFor("surname", p)).toEqual({ sort: "surname", dir: "desc" });
  });
});

describe("paramPrefix", () => {
  it("reads only its own namespaced parameters", () => {
    const sp = { page: "5", pend_page: "2", pend_sort: "raised", sort: "surname" };
    const pend = parseTableParams(sp, {
      prefix: "pend",
      sortable: ["raised"],
    });
    expect(pend.page).toBe(2);
    expect(pend.sort).toBe("raised");
  });

  it("leaves an unprefixed table reading the bare names", () => {
    const sp = { page: "5", pend_page: "2" };
    expect(parseTableParams(sp).page).toBe(5);
  });

  it("ignores a sibling's sort even when the column name is shared", () => {
    // Both tables have a "raised" column. Sorting one must not sort the other.
    const sp = { pend_sort: "raised" };
    expect(parseTableParams(sp, { sortable: ["raised"] }).sort).toBeNull();
  });

  it("writes namespaced parameters and preserves the sibling's", () => {
    const href = buildTableHref(
      "/approvals",
      { page: "3", pend_page: "2" },
      { sort: "raised", dir: "desc" },
      "pend",
    );
    expect(href).toContain("pend_sort=raised");
    expect(href).toContain("pend_dir=desc");
    // The other table stays exactly where it was.
    expect(href).toContain("page=3");
  });

  it("resets only its own page, not the sibling's", () => {
    // This is the bug the prefix exists to prevent: filtering one table
    // silently rewinding the other to page one.
    const href = buildTableHref(
      "/approvals",
      { page: "3", pend_page: "7" },
      { q: "moyo" },
      "pend",
    );
    expect(href).not.toContain("pend_page=");
    expect(href).toContain("page=3");
  });
});
