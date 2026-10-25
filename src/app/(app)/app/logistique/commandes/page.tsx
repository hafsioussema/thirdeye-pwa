import { OrdersView } from "@/components/logistics/views/orders-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { listOrdersQuery } from "@/lib/logistics/delivery-schemas";
import { listOrders } from "@/lib/logistics/orders";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Commandes" };

/** Lot 2: equipment orders; `?status=` is the filter the page opens with (the view filters in place). */
export default async function Page({ searchParams }: PageProps<"/app/logistique/commandes">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/commandes" });
  const parsed = listOrdersQuery.safeParse({ status: (await searchParams).status || undefined });
  const status = parsed.success ? parsed.data.status : undefined;
  await connectDb();
  const [orders, places] = await Promise.all([listOrders(user, {}), listPlaces(user)]);
  return <OrdersView orders={orders} places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} status={status} />;
}
