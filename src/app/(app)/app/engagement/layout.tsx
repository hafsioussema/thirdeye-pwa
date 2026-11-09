import { Suspense } from "react";
import { EngagementNav } from "@/components/engagement/engagement-nav";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";

const ROLES = [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET] as const;

async function Nav() {
  const user = await requireRole(ROLES, { next: "/app/engagement" });
  return <EngagementNav brand={user.role === Role.COMPANY} />;
}

/** Module 6 (Engagement client): its own area with its own navigation, inside the app shell. */
export default function EngagementLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="mb-6 h-11" aria-hidden="true" />}><Nav /></Suspense>
      {children}
    </>
  );
}
