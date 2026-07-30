import { redirect } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { AppError } from "@/lib/errors";

/**
 * Layout for printable pages.
 *
 * No sidebar, no company switcher, no notification bell. Navigation chrome on
 * a printed page is wasted ink and implies the reader could click it.
 *
 * Authentication is still enforced — a printable view is a different rendering
 * of the same data, not a different door to it. The page itself re-checks the
 * permission and runs the report under the caller's own row level security.
 */
export default async function PrintLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  try {
    await getAccessContext();
  } catch (err) {
    if (err instanceof AppError && err.code === "UNAUTHENTICATED") {
      redirect("/login");
    }
    throw err;
  }

  return <main className="min-h-screen bg-white">{children}</main>;
}
