import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { IncentiveForm } from "@/components/engagement/incentive-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";
import { incentiveDetail } from "@/lib/engagement/incentives";
import { validId } from "@/lib/engagement/scope";

export const instant = false;
export const metadata = { title: "Offre" };

export default async function Page({ params }: PageProps<"/app/engagement/offres/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/engagement/offres/${id}` });
  if (!validId(id)) notFound();
  const t = await getTranslations("Engagement.offer");
  await connectDb();
  const offer = await incentiveDetail(user, id).catch(() => null);
  if (!offer) notFound();
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader className="mb-0" title={offer.title} lead={t("editLead")} />
      <IncentiveForm key={offer.updatedAt} offer={offer} campaigns={await campaignOptions(user)} />
    </div>
  );
}
