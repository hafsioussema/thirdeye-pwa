import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OperatorSessionPanel, OwnerSessionPanel } from "@/components/engagement/session-panels";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listGrants } from "@/lib/engagement/access";
import { validId } from "@/lib/engagement/scope";
import { participationPath, sessionDetail } from "@/lib/engagement/sessions";

export const instant = false;
export const metadata = { title: "Séance" };

export default async function Page({ params }: PageProps<"/app/engagement/seances/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET], { next: `/app/engagement/seances/${id}` });
  if (!validId(id)) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "Engagement.session" });
  await connectDb();
  const detail = await sessionDetail(user, id).catch(() => null);
  if (!detail) notFound();
  if ("owner" in detail) {
    const [path, grants] = await Promise.all([participationPath(user, id).catch(() => null), listGrants(user, id)]);
    return (
      <div className="mx-auto grid w-full max-w-4xl gap-6">
        <PageHeader className="mb-0" title={detail.owner.name} lead={t("ownerLead")} />
        <OwnerSessionPanel key={`${detail.owner.status}:${detail.owner.counters.responses}:${detail.owner.counters.couponsRedeemed}`} session={detail.owner} path={path} grants={grants} />
      </div>
    );
  }
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader className="mb-0" title={detail.briefing.name} lead={t("operatorLead")} />
      <OperatorSessionPanel briefing={detail.briefing} path={detail.participationPath} />
    </div>
  );
}
