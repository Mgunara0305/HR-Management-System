import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { getActiveCompany } from "@/lib/company-context";
import { AppError } from "@/lib/errors";
import { filterNavSections } from "@/config/navigation";
import { SidebarNav } from "@/components/shell/sidebar-nav";
import { MobileNav } from "@/components/shell/mobile-nav";
import { CompanySwitcher } from "@/components/shell/company-switcher";
import { UserMenu } from "@/components/shell/user-menu";
import { NotificationBell } from "@/components/shell/notification-bell";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  let ctx;
  try {
    ctx = await getAccessContext();
  } catch (err) {
    if (err instanceof AppError && err.code === "UNAUTHENTICATED") {
      redirect("/login");
    }
    throw err;
  }

  const activeCompany = await getActiveCompany(ctx);
  const sections = filterNavSections(ctx.permissions);

  return (
    <div className="flex min-h-screen w-full">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-background lg:flex">
        <div className="flex h-14 items-center gap-2 border-b px-5">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Building2 className="size-4" aria-hidden />
          </div>
          <Link href="/dashboard" className="text-sm font-semibold">
            IHRMS
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <SidebarNav sections={sections} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/75">
          <MobileNav sections={sections} />
          <CompanySwitcher
            companies={ctx.companies.map((c) => ({
              id: c.id,
              name: c.name,
              code: c.code,
            }))}
            activeCompanyId={activeCompany?.id ?? null}
          />
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <UserMenu fullName={ctx.profile.full_name} email={ctx.profile.email} />
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
