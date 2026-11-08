import { ArrowLeft, ChevronRight, History } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { StrategyForm } from "@/components/campaigns/strategy-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { campaignAiEnabled } from "@/lib/campaigns/ai";
import { governorateLabel } from "@/lib/campaigns/governorates";
import { listStrategies } from "@/lib/campaigns/strategy";
import { connectDb } from "@/lib/db";
import { addDays, dayString, today } from "@/lib/teams/days";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Planifier avec l'IA" };

/** The AI strategy planner: the form, and the brand's saved strategies to come back to. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/campagnes/strategie" });
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns.strategy" });
  await connectDb();
  const { items } = await listStrategies(user);
  const start = today();

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <Link href="/app/campagnes" className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("back")}
      </Link>
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      <StrategyForm today={dayString(start)} defaultEnd={dayString(addDays(start, 89))} aiEnabled={campaignAiEnabled()} />

      {items.length > 0 && (
        <section className="grid gap-3" aria-labelledby="s-history">
          <h2 id="s-history" className="flex items-center gap-2 text-xl font-semibold"><History className="size-5 text-muted-foreground" aria-hidden="true" />{t("history.title")}</h2>
          <ul className="grid gap-2">
            {items.map((s) => (
              <li key={s.id}>
                <Link href={`/app/campagnes/strategie/${s.id}`} className="flex items-center justify-between gap-3 rounded-md border border-border bg-card p-4 hover:bg-muted">
                  <span className="grid min-w-0 gap-1">
                    <span className="font-medium">{t("history.item", { from: formatDay(s.startsAt), to: formatDay(s.endsAt), budget: formatTnd(s.budget) })}</span>
                    <span className="truncate text-sm text-muted-foreground">{s.governorates.map(governorateLabel).join(", ")} · {t("history.count", { plans: s.plans, adopted: s.adopted })}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
