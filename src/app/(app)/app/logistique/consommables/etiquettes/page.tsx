import { SupplyLabelsView } from "@/components/logistics/views/supply-labels";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listSupplies } from "@/lib/logistics/supplies";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Codes-barres" };

/** Lot 5: barcode labels to print. `?ids=a,b` only those products; otherwise every product in use. */
export default async function Page({ searchParams }: PageProps<"/app/logistique/consommables/etiquettes">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/consommables/etiquettes" });
  const raw = (await searchParams).ids;
  const ids = String(Array.isArray(raw) ? raw.join(",") : (raw ?? "")).split(",").filter((id) => /^[a-f\d]{24}$/i.test(id));
  await connectDb();
  const { supplies } = await listSupplies(user);
  const shown = supplies.filter((s) => !s.retiredAt && (!ids.length || ids.includes(s.id)));
  return <SupplyLabelsView supplies={shown} single={ids.length === 1} />;
}
