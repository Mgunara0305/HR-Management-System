import { describe, expect, it } from "vitest";

import { filterNavSections, NAV_SECTIONS } from "@/config/navigation";
import { PERMISSIONS } from "@/lib/permissions/keys";

describe("filterNavSections", () => {
  it("shows only permission-free items to a user with no permissions", () => {
    const sections = filterNavSections(new Set());
    const hrefs = sections.flatMap((s) => s.items.map((i) => i.href));
    expect(hrefs).toContain("/dashboard");
    expect(hrefs).toContain("/notifications");
    expect(hrefs).not.toContain("/organisation/companies");
    expect(hrefs).not.toContain("/admin/users");
    expect(hrefs).not.toContain("/settings");
  });

  it("reveals organisation items with organisation.read", () => {
    const sections = filterNavSections(
      new Set([PERMISSIONS.ORGANISATION_READ]),
    );
    const hrefs = sections.flatMap((s) => s.items.map((i) => i.href));
    expect(hrefs).toContain("/organisation/companies");
    expect(hrefs).toContain("/organisation/branches");
    expect(hrefs).not.toContain("/admin/users");
  });

  it("drops empty sections entirely", () => {
    const sections = filterNavSections(new Set());
    for (const section of sections) {
      expect(section.items.length).toBeGreaterThan(0);
    }
  });

  it("shows every configured item to a user holding all permissions", () => {
    const all = new Set(Object.values(PERMISSIONS));
    const sections = filterNavSections(all);
    const total = NAV_SECTIONS.reduce((n, s) => n + s.items.length, 0);
    const visible = sections.reduce((n, s) => n + s.items.length, 0);
    expect(visible).toBe(total);
  });
});
