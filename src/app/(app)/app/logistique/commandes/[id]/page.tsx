import { notFound } from "next/navigation";
import { OrderView } from "@/components/logistics/views/orders-views";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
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
  const order = await getOrder(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  return <OrderView order={order} />;
}
