import { Gift, MessageSquareHeart, ScanLine } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { DemoBanner, Empty, Stat, StatusBadge } from "@/components/engagement/ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { computeAnalytics } from "@/lib/engagement/analytics";
import { listSessions, mySessions } from "@/lib/engagement/sessions";
import { connectDb } from "@/lib/db";

export const instant = false; // per-user page, see app/layout.tsx
export const metadata = { title: "Engagement client" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET], { next: "/app/engagement" });
  const locale = localeFor(user.role);
  const t = await getTranslations({ locale, namespace: "Engagement" });
  const f = await getFormatter({ locale });
  await connectDb();

  if (user.role !== Role.COMPANY) {
    const mine = await mySessions(user);
    return (
      <div className="mx-auto grid w-full max-w-6xl gap-6">
        <PageHeader className="mb-0" title={t("field.title")} lead={t("field.lead")} />
        {mine.length === 0 ? (
          <Empty icon={<MessageSquareHeart />} title={t("field.empty.title")} text={t("field.empty.text")} />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {mine.map((s) => (
              <li key={s.id} className="grid">
                <Card className="grid content-start gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold [overflow-wrap:anywhere]">{s.name}</h2><StatusBadge kind="session" status={s.status} /></div>
                  <p className="text-sm text-muted-foreground">{s.stand.storeName} · {s.stand.name} · {s.stand.city}</p>
                  <p className="text-sm">{f.dateTime(new Date(s.startsAt), { dateStyle: "medium", timeStyle: "short" })} → {f.dateTime(new Date(s.endsAt), { dateStyle: "medium", timeStyle: "short" })}</p>
                  <p className="tabular text-sm">{t("field.counters", { r: s.counters.responses, t: s.target, i: s.counters.couponsIssued, u: s.counters.couponsRedeemed })}</p>
                  <div className="mt-1"><Button asChild variant="outline"><Link href={`/app/engagement/seances/${s.id}`}>{t("field.open")}</Link></Button></div>
                </Card>
              </li>
            ))}
          </ul>
        )}
        <div><Button asChild variant="pop"><Link href="/app/engagement/valider"><ScanLine />{t("nav.redeem")}</Link></Button></div>
      </div>
    );
  }

  const [data, sessions] = await Promise.all([computeAnalytics(user, {}), listSessions(user, {})]);
  const pct = (v: number | null) => (v === null ? t("analytics.notAvailable") : f.number(v, { style: "percent", maximumFractionDigits: 1 }));
  const live = sessions.filter((s) => s.status === "live");
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("overview.title")} lead={t("overview.lead")} action={<Button asChild variant="pop"><Link href="/app/engagement/seances/nouvelle">{t("overview.newSession")}</Link></Button>} />
      {data.demo && <DemoBanner />}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Stat label={t("analytics.kpi.responses")} value={data.totals.responses} />
        <Stat label={t("analytics.kpi.issued")} value={data.totals.couponsIssued} />
        <Stat label={t("analytics.kpi.redeemed")} value={data.totals.couponsRedeemed} hint={t("analytics.kpi.notSales")} />
        <Stat label={t("analytics.kpi.rate")} value={pct(data.totals.redemptionRate)} hint={data.totals.couponsIssued ? t("analytics.kpi.rateHint", { redeemed: data.totals.couponsRedeemed, issued: data.totals.couponsIssued }) : t("analytics.kpi.rateNone")} />
      </dl>

      <section aria-labelledby="live" className="grid gap-3">
        <h2 id="live" className="text-lg font-semibold">{t("overview.live", { n: live.length })}</h2>
        {sessions.length === 0 ? (
          <Empty icon={<Gift />} title={t("overview.empty.title")} text={t("overview.empty.text")} action={<Button asChild variant="pop"><Link href="/app/engagement/enquetes/nouvelle">{t("overview.empty.cta")}</Link></Button>} />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {sessions.slice(0, 6).map((s) => (
              <li key={s.id} className="grid">
                <Card className="grid content-start gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold [overflow-wrap:anywhere]">{s.name}</h3><StatusBadge kind="session" status={s.status} /></div>
                  <p className="text-sm text-muted-foreground">{s.stand.storeName} · {s.stand.city}</p>
                  <p className="tabular text-sm">{t("field.counters", { r: s.counters.responses, t: s.target, i: s.counters.couponsIssued, u: s.counters.couponsRedeemed })}</p>
                  <div className="mt-1"><Button asChild variant="outline"><Link href={`/app/engagement/seances/${s.id}`}>{t("field.open")}</Link></Button></div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="max-w-[70ch] text-sm text-muted-foreground">{t("overview.scope")}</p>
    </div>
  );
}
