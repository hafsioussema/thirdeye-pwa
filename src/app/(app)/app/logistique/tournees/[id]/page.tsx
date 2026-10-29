import { notFound } from "next/navigation";
import { TourView } from "@/components/logistics/views/tours-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { aiAvailable } from "@/lib/ai/gemini";
import { getTour, tourLoad } from "@/lib/logistics/tours";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Tournée" };

export default async function Page({ params }: PageProps<"/app/logistique/tournees/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/tournees/${id}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  await connectDb();
  const [tour, load] = await Promise.all([getTour(user, id), tourLoad(user, id)]).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  return <TourView tour={tour} load={load} ai={aiAvailable()} />;
}
