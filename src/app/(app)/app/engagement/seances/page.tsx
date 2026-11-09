import { CalendarClock, Plus } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Empty, StatusBadge } from "@/components/engagement/ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listSessions, mySessions } from "@/lib/engagement/sessions";

export const instant = false;
export const metadata = { title: "Séances" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET], { next: "/app/engagement/seances" });
  const locale = localeFor(user.role);
  const t = await getTranslations({ locale, namespace: "Engagement.session" });
  const f = await getFormatter({ locale });
  await connectDb();
  const brand = user.role === Role.COMPANY;
  const rows = brand
    ? await listSessions(user, {})
    : (await mySessions(user)).map((s) => ({ id: s.id, name: s.name, status: s.status, stand: s.stand, startsAt: s.startsAt, endsAt: s.endsAt, counters: s.counters, target: s.target }));
  const New = brand ? <Button asChild variant="pop"><Link href="/app/engagement/seances/nouvelle"><Plus />{t("new")}</Link></Button> : undefined;
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("listTitle")} lead={brand ? t("listLead") : t("listLeadField")} action={New} />
      {rows.length === 0 ? <Empty icon={<CalendarClock />} title={t("empty.title")} text={brand ? t("empty.text") : t("empty.textField")} action={New} /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((s) => (
            <li key={s.id} className="grid">
              <Card className="grid content-start gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold [overflow-wrap:anywhere]">{s.name}</h2><StatusBadge kind="session" status={s.status} /></div>
                <p className="text-sm text-muted-foreground">{s.stand.storeName} · {s.stand.city}</p>
                <p className="text-sm">{f.dateTime(new Date(s.startsAt), { dateStyle: "medium", timeStyle: "short" })} → {f.dateTime(new Date(s.endsAt), { dateStyle: "medium", timeStyle: "short" })}</p>
                <p className="tabular text-sm">{t("summary", { r: s.counters.responses, t: s.target, i: s.counters.couponsIssued, u: s.counters.couponsRedeemed })}</p>
                <div className="mt-1"><Button asChild variant="outline"><Link href={`/app/engagement/seances/${s.id}`}>{t("open")}</Link></Button></div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
