import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { SessionForm } from "@/components/engagement/session-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";
import { listIncentives } from "@/lib/engagement/incentives";
import { sessionDetail } from "@/lib/engagement/sessions";
import { validId } from "@/lib/engagement/scope";
import { publishedSurveyOptions } from "@/lib/engagement/surveys";

export const instant = false;
export const metadata = { title: "Modifier la séance" };

export default async function Page({ params }: PageProps<"/app/engagement/seances/[id]/modifier">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/engagement/seances/${id}/modifier` });
  if (!validId(id)) notFound();
  const t = await getTranslations("Engagement.session");
  await connectDb();
  const detail = await sessionDetail(user, id).catch(() => null);
  if (!detail || !("owner" in detail) || detail.owner.status !== "draft") notFound();
  const [campaigns, surveys, offers] = await Promise.all([campaignOptions(user), publishedSurveyOptions(user), listIncentives(user, {})]);
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader className="mb-0" title={t("editTitle")} />
      <SessionForm session={detail.owner} campaigns={campaigns} surveys={surveys} offers={offers.map((o) => ({ id: o.id, title: o.title, campaignId: o.campaignId, status: o.status }))} />
    </div>
  );
}
