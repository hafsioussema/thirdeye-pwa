import { notFound } from "next/navigation";
import { ComingSoon } from "@/components/app/coming-soon";
import { requireUser } from "@/lib/auth/server";
import { navFor, sectionKeys } from "@/lib/nav";

export const instant = false; // per-user page, see layout.tsx

// Destinations that exist in the navigation but have no screen yet: a clear empty state instead of a 404.
export default async function Page({ params }: PageProps<"/app/[section]">) {
  const { section } = await params;
  const key = sectionKeys[section];
  const user = await requireUser({ next: `/app/${section}` });
  if (!key || !navFor[user.role].some((i) => i.href === `/app/${section}`)) notFound();
  return <ComingSoon user={user} navKey={key} />;
}
