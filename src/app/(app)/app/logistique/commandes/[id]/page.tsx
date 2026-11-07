import { notFound } from "next/navigation";
import { OrderView } from "@/components/logistics/views/orders-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { listCampaigns } from "@/lib/campaigns/service";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { getOrder } from "@/lib/logistics/orders";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Commande" };

export default async function Page({ params }: PageProps<"/app/logistique/commandes/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/commandes/${id}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  await connectDb();
  const [order, campaigns] = await Promise.all([
    getOrder(user, id).catch((e) => {
      if (e instanceof HttpError && e.status === 404) notFound();
      throw e;
    }),
    listCampaigns(user, {}),
  ]);
  // Its own campaign stays in the list even once archived, so the page still names it.
  const shown = campaigns.filter((c) => c.status !== "archived" || c.id === order.campaignId).map((c) => ({ id: c.id, name: c.name, startsAt: c.startsAt, endsAt: c.endsAt }));
  return <OrderView order={order} campaigns={shown} />;
}
