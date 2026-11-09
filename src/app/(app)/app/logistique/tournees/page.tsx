import { ToursView } from "@/components/logistics/views/tours-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { listOrders } from "@/lib/logistics/orders";
import { aiAvailable } from "@/lib/ai/gemini";
import { listTours } from "@/lib/logistics/tours";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Tournées" };

/** Lot 2: delivery runs, and planning a new one from the ready orders. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/tournees" });
  await connectDb();
  const [tours, ready, places] = await Promise.all([listTours(user), listOrders(user, { status: "ready" }), listPlaces(user)]);
  const depots = places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  return <ToursView tours={tours} readyOrders={ready} depots={depots} ai={aiAvailable()} />;
}
