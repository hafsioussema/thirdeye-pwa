import { OrdersView } from "@/components/logistics/views/orders-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { listCampaigns } from "@/lib/campaigns/service";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { listOrdersQuery } from "@/lib/logistics/delivery-schemas";
import { listOrders } from "@/lib/logistics/orders";
import { listSupplies } from "@/lib/logistics/supplies";
import { orderPreset, supplyOptions } from "@/lib/logistics/supply-schemas";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Commandes" };

/**
 * Lot 2: equipment orders; `?status=` is the filter the page opens with (the view filters in place). `?site=&supply=id:qty`
 * opens a new order filled in (lot 5: "Order" on a product running out), `?campaign=<id>` one serving that campaign (the
 * campaign page of module 2).
 */
export default async function Page({ searchParams }: PageProps<"/app/logistique/commandes">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/commandes" });
  const sp = await searchParams;
  const parsed = listOrdersQuery.safeParse({ status: sp.status || undefined });
  const status = parsed.success ? parsed.data.status : undefined;
  await connectDb();
  const [orders, places, { supplies }, campaigns] = await Promise.all([listOrders(user, {}), listPlaces(user), listSupplies(user), listCampaigns(user, {})]);
  return (
    <OrdersView orders={orders} places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} status={status}
      supplies={supplyOptions(supplies)} preset={orderPreset(sp.site, sp.supply, sp.campaign)}
      campaigns={campaigns.filter((c) => c.status !== "archived").map((c) => ({ id: c.id, name: c.name, startsAt: c.startsAt, endsAt: c.endsAt }))} />
  );
}
