import { DashboardView } from "@/components/logistics/views/dashboard-view";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { getSnapshot } from "@/lib/logistics/assets";
import { listOrders } from "@/lib/logistics/orders";
import { listRepairs } from "@/lib/logistics/repairs";
import { listSupplies } from "@/lib/logistics/supplies";
import { PERIODS, statsHistory, type Period } from "@/lib/logistics/stats";
import { listTours } from "@/lib/logistics/tours";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Tableau de bord logistique" };

/** Lot 8: how the equipment works, what is tied up, what it costs and what needs doing. The view does the sums. */
export default async function Page({ searchParams }: PageProps<"/app/logistique/tableau-de-bord">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/tableau-de-bord" });
  const { p } = await searchParams;
  await connectDb();
  const [{ assets, history }, orders, tours, repairs, { supplies, moves }] = await Promise.all([getSnapshot(user), listOrders(user), listTours(user), listRepairs(user), listSupplies(user)]);
  const period = PERIODS.includes(p as Period) ? (p as Period) : "90";
  return <DashboardView data={{ assets, orders, tours, repairs, history: statsHistory(history), supplies, supplyMoves: moves }} period={period} today={new Date().toISOString().slice(0, 10)} />;
}
