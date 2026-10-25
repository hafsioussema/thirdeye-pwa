import { headers } from "next/headers";
import { LabelsView } from "@/components/logistics/views/labels-view";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listAssets } from "@/lib/logistics/assets";
import { codeFrom } from "@/lib/logistics/codes";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Étiquettes QR" };

/**
 * A printable A4 sheet of QR labels. The URL uses the address this page was opened from (print from
 * http://<mac>.local:3001 to test with a phone). `?codes=A,B` prints only those pieces, `?placeId=` the pieces in one
 * place; otherwise every piece (first 200).
 */
export default async function Page({ searchParams }: PageProps<"/app/logistique/etiquettes">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/etiquettes" });
  const sp = await searchParams;
  const raw = sp.codes;
  const codes = String(Array.isArray(raw) ? raw.join(",") : (raw ?? "")).split(",").flatMap((c) => codeFrom(c) ?? []);
  const placeId = typeof sp.placeId === "string" && /^[a-f\d]{24}$/i.test(sp.placeId) ? sp.placeId : undefined;
  await connectDb();
  const assets = await listAssets(user, { placeId, ...(codes.length && { codes }) });

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.includes(".local") || /^\d/.test(host) ? "http" : "https");
  return <LabelsView assets={assets} origin={`${proto}://${host}`} />;
}
