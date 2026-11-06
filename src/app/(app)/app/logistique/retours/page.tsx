import { ReturnsView } from "@/components/logistics/views/returns-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { listOrders } from "@/lib/logistics/orders";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Retours" };

/** Lot 6: what should come back from the sites, and the returns under way. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/retours" });
  await connectDb();
  const [orders, places] = await Promise.all([listOrders(user), listPlaces(user)]);
  return <ReturnsView orders={orders} depots={places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} />;
}
