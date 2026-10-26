import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { IncentiveForm } from "@/components/engagement/incentive-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";

export const instant = false;
export const metadata = { title: "Nouvelle offre" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/engagement/offres/nouvelle" });
  const t = await getTranslations("Engagement.offer");
  await connectDb();
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader className="mb-0" title={t("newTitle")} lead={t("newLead")} />
      <IncentiveForm offer={null} campaigns={await campaignOptions(user)} />
    </div>
  );
}
