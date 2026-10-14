import { Suspense } from "react";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { AppShell } from "@/components/app/app-shell";
import { requireUser } from "@/lib/auth/server";
import { navFor } from "@/lib/nav";
import { createElement } from "react";
import { me } from "@/lib/users/service";
import { connectDb } from "@/lib/db";

async function Shell({ children }: { children: React.ReactNode }) {
  const principal = await requireUser({ next: "/app" });
  await connectDb();
  const profile = await me(principal);
  const items = navFor[principal.role].map(({ key, href, Icon }) => ({ key, href, icon: createElement(Icon) }));
  return (
    <AppShell items={items} user={{ name: profile.name, role: principal.role }}>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </AppShell>
  );
}

// Everything under /app depends on the signed-in user, so it cannot be part of a static shell. `instant = false` marks the
// segment as allowed to block (Next docs: instant-navigation, "opting out"); Suspense boundaries still stream the page.
export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="min-h-dvh" aria-hidden="true" />}><Shell>{children}</Shell></Suspense>;
}
