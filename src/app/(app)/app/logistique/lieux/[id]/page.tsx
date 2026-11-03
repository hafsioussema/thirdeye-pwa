import { notFound } from "next/navigation";
import { PlaceView } from "@/components/logistics/views/places-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listAssets, listPlaces } from "@/lib/logistics/assets";
import { listOrders } from "@/lib/logistics/orders";
import { listSupplies } from "@/lib/logistics/supplies";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Lieu" };

/** One depot or site: where it is, what is there (pieces, consumables), and shortcuts to edit it, print its labels or scan pieces into it. */
export default async function Page({ params }: PageProps<"/app/logistique/lieux/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/lieux/${id}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  await connectDb();
  const all = await listPlaces(user, { includeArchived: true });
  const place = all.find((p) => p.id === id);
  if (!place) notFound();
  const [assets, { supplies, moves }, orders] = await Promise.all([listAssets(user, { placeId: id }), listSupplies(user), listOrders(user)]);
  return <PlaceView place={place} assets={assets} places={all} stock={{ supplies, moves, orders, today: new Date().toISOString().slice(0, 10) }} />;
}
