import { Building2 } from "lucide-react";

import { publicEnv } from "@/lib/env";

export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <div className="mb-8 flex flex-col items-center gap-2 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Building2 className="size-6" aria-hidden />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">IHRMS</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          {publicEnv.appName}
        </p>
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
