import { redirect } from "next/navigation";
import { HomeView } from "@/components/logistics/views/home-view";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { countByStatus, findCode, listAssets, listPlaces, progress } from "@/lib/logistics/assets";
import { codeFrom } from "@/lib/logistics/codes";
import { listAssetsQuery } from "@/lib/logistics/schemas";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Logistique" };

/** Module 5: the brand's equipment, where each piece is, and the way to its passport, labels and scanner. */
export default async function Page({ searchParams }: PageProps<"/app/logistique">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique" });
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  await connectDb();

  // A code typed or pasted in the search box (or sent by a USB barcode scanner, which types it + Enter) opens its passport.
  const typed = one(sp.q);
  const exact = typed ? codeFrom(typed) : null;
  if (exact && (await findCode(user, exact))) redirect(`/app/logistique/m/${exact}`);

  // Bad filters from a hand-edited URL are simply ignored.
  const parsed = listAssetsQuery.safeParse({ retired: one(sp.retired), status: one(sp.status), category: one(sp.category), placeId: one(sp.placeId), sort: one(sp.sort), q: typed });
  const filters = parsed.success ? parsed.data : {};
  // Every piece (in use and retired): the view filters, searches and sorts them in place, without a round trip.
  // ponytail: 2000 of each, like the offline copy (getSnapshot); page it if a brand ever owns more.
  const [active, retired, counts, places, done] = await Promise.all([
    listAssets(user, {}, 2000), listAssets(user, { retired: '1' }, 2000), countByStatus(user), listPlaces(user), progress(user),
  ]);

  return <HomeView assets={[...active, ...retired]} counts={counts} places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} done={done} filters={filters} />;
}
