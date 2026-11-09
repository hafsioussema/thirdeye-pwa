import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { CampaignForm } from "@/components/campaigns/campaign-form";
import type { Principal } from "@/lib/auth/principal";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { campaignAiEnabled } from "@/lib/campaigns/ai";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { getCampaign } from "@/lib/campaigns/service";
import { campaignFormOptions } from "@/lib/campaigns/spaces";
import { dayCount } from "@/lib/campaigns/types";
import { connectDb } from "@/lib/db";
import { addDays, dayString, today } from "@/lib/teams/days";
import { me } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Nouvelle campagne" };

/**
 * "Dupliquer": the campaign to copy, its dates moved to start today with the same length, and its name marked as a
 * copy. null when `from` is not one of the caller's campaigns (the form then starts empty, nothing is revealed).
 */
async function templateFrom(user: Principal, from: unknown, copyName: (name: string) => string): Promise<CampaignView | null> {
  if (typeof from !== "string" || !/^[a-f\d]{24}$/i.test(from)) return null;
  const c = await getCampaign(user, from).catch(() => null); // 404 for anything that is not the caller's
  if (!c) return null;
  const start = today();
  return { ...c, name: copyName(c.name).slice(0, 80), startsAt: dayString(start), endsAt: dayString(addDays(start, dayCount(c.startsAt, c.endsAt) - 1)) };
}

/** A new campaign with everything it needs, on one page; or a copy of a past one (?from=<id>). */
export default async function Page({ searchParams }: PageProps<"/app/campagnes/nouvelle">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/campagnes/nouvelle" });
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns" });
  await connectDb();
  const [options, profile, template] = await Promise.all([
    campaignFormOptions(user),
    me(user),
    searchParams.then((sp) => templateFrom(user, sp.from, (name) => t("form.copyName", { name }))),
  ]);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <Link
        href={template ? `/app/campagnes/${template.id}` : "/app/campagnes"}
        className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{template ? t("form.backToCampaign") : t("form.back")}
      </Link>
      <PageHeader
        className="mb-0"
        title={template ? t("form.duplicateTitle") : t("form.createTitle")}
        lead={template ? t("form.duplicateLead") : undefined}
      />
      <CampaignForm
        today={dayString(today())}
        defaultClient={profile.name}
        template={template ?? undefined}
        aiEnabled={campaignAiEnabled()}
        {...options}
      />
    </div>
  );
}
