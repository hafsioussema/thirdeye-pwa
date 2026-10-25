import { ScanView } from "@/components/logistics/views/scan-view";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Scanner" };

/** `?to=<placeId>` (from a place's page) preselects where the scanned pieces go. */
export default async function Page({ searchParams }: PageProps<"/app/logistique/scan">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/scan" });
  await connectDb();
  const places = await listPlaces(user);
  const to = (await searchParams).to;
  return <ScanView places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} initialPlaceId={typeof to === "string" ? to : undefined} />;
}
