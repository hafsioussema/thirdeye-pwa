import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { SessionForm } from "@/components/engagement/session-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";
import { listIncentives } from "@/lib/engagement/incentives";
import { publishedSurveyOptions } from "@/lib/engagement/surveys";

export const instant = false;
export const metadata = { title: "Nouvelle séance" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/engagement/seances/nouvelle" });
  const t = await getTranslations("Engagement.session");
  await connectDb();
  const [campaigns, surveys, offers] = await Promise.all([campaignOptions(user), publishedSurveyOptions(user), listIncentives(user, {})]);
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader className="mb-0" title={t("newTitle")} lead={t("newLead")} />
      <SessionForm session={null} campaigns={campaigns} surveys={surveys} offers={offers.map((o) => ({ id: o.id, title: o.title, campaignId: o.campaignId, status: o.status }))} />
    </div>
  );
}
