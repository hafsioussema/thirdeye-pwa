import { PlacesPageView } from "@/components/logistics/views/places-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Lieux" };

/** Depots (where equipment is stored) and sites (where it is sent), as a list or on a map. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/lieux" });
  await connectDb();
  return <PlacesPageView places={await listPlaces(user)} />;
}
