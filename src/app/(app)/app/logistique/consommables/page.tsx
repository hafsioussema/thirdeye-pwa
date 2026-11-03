import { SuppliesView, type SuppliesFilters } from "@/components/logistics/views/supplies-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { listOrders } from "@/lib/logistics/orders";
import { listSupplies } from "@/lib/logistics/supplies";
import { SUPPLY_KINDS, SUPPLY_SORTS, type SupplyKind } from "@/lib/logistics/supply-schemas";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Consommables" };

/** Lot 5: products, samples, flyers and goodies, their stock in each place and what runs out. The view does the forecast. */
export default async function Page({ searchParams }: PageProps<"/app/logistique/consommables">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/consommables" });
  const sp = await searchParams;
  await connectDb();
  const [{ supplies, moves }, orders, places] = await Promise.all([listSupplies(user), listOrders(user), listPlaces(user)]);
  const filters: SuppliesFilters = {
    q: typeof sp.q === "string" ? sp.q.slice(0, 80) : undefined,
    kind: SUPPLY_KINDS.includes(sp.kind as SupplyKind) ? (sp.kind as SupplyKind) : undefined,
    sort: SUPPLY_SORTS.find((s) => s === sp.sort),
  };
  return <SuppliesView supplies={supplies} moves={moves} orders={orders} places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} filters={filters} today={new Date().toISOString().slice(0, 10)} />;
}
