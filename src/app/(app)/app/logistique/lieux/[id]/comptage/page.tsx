import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CountSheetView } from "@/components/logistics/views/count-sheet";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "QR de comptage" };

/** Lot 5: a site's count QR to print. Its URL uses the address this page was opened from, like the labels. */
export default async function Page({ params }: PageProps<"/app/logistique/lieux/[id]/comptage">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/lieux/${id}/comptage` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  await connectDb();
  const place = (await listPlaces(user)).find((p) => p.id === id);
  if (!place || place.kind !== "site") notFound();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.includes(".local") || /^\d/.test(host) ? "http" : "https");
  return <CountSheetView place={place} origin={`${proto}://${host}`} />;
}
