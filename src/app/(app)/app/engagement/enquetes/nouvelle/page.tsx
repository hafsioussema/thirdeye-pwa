import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { SurveyBuilder } from "@/components/engagement/survey-builder";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";

export const instant = false;
export const metadata = { title: "Nouvelle enquête" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/engagement/enquetes/nouvelle" });
  const t = await getTranslations("Engagement.surveys");
  await connectDb();
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <PageHeader className="mb-0" title={t("newTitle")} lead={t("newLead")} />
      <SurveyBuilder survey={null} campaigns={await campaignOptions(user)} />
    </div>
  );
}
