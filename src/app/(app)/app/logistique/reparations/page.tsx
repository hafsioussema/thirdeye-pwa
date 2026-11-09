import { RepairsView } from "@/components/logistics/views/repairs-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { listRepairs } from "@/lib/logistics/repairs";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Réparations" };

/** Lot 6: the repair files of the brand's equipment. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/reparations" });
  await connectDb();
  const [repairs, places] = await Promise.all([listRepairs(user), listPlaces(user)]);
  return <RepairsView repairs={repairs} depots={places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} />;
}
