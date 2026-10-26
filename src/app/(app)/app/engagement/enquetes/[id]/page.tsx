import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { SurveyBuilder } from "@/components/engagement/survey-builder";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";
import { validId } from "@/lib/engagement/scope";
import { surveyDetail } from "@/lib/engagement/surveys";
import { notFound } from "next/navigation";

export const instant = false;
export const metadata = { title: "Enquête" };

export default async function Page({ params }: PageProps<"/app/engagement/enquetes/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/engagement/enquetes/${id}` });
  if (!validId(id)) notFound();
  const t = await getTranslations("Engagement.surveys");
  await connectDb();
  const survey = await surveyDetail(user, id).catch(() => null);
  if (!survey) notFound();
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <PageHeader className="mb-0" title={survey.title} lead={t("usage", { sessions: survey.usage.sessions, responses: survey.usage.responses })} />
      <SurveyBuilder key={survey.id} survey={survey} campaigns={await campaignOptions(user)} versions={survey.versions} />
    </div>
  );
}
