import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { CampaignForm } from "@/components/campaigns/campaign-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { getCampaign } from "@/lib/campaigns/service";
import { campaignFormOptions } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { dayString, today } from "@/lib/teams/days";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Modifier la campagne" };

/** Edits a campaign with the same form as creation. Archived or finished campaigns are read-only. */
export default async function Page({ params }: PageProps<"/app/campagnes/[id]/modifier">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/campagnes/${id}/modifier` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns" });
  await connectDb();
  const [campaign, options] = await Promise.all([getCampaign(user, id), campaignFormOptions(user)]).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const editable = campaign.status === "draft" || campaign.status === "planned" || campaign.status === "active";

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <Link href={`/app/campagnes/${id}`} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("form.backToCampaign")}
      </Link>
      <PageHeader className="mb-0" title={t("form.editTitle")} lead={campaign.name} />
      {editable ? <CampaignForm today={dayString(today())} campaign={campaign} aiEnabled={false} {...options} /> : <p>{t("errors.locked")}</p>}
    </div>
  );
}
