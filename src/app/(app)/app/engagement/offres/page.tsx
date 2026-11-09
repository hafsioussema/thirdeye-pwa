import { Gift, Plus } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Empty, StatusBadge } from "@/components/engagement/ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listIncentives } from "@/lib/engagement/incentives";

export const instant = false;
export const metadata = { title: "Offres" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/engagement/offres" });
  const t = await getTranslations("Engagement.offer");
  const f = await getFormatter();
  await connectDb();
  const rows = await listIncentives(user, {});
  const New = <Button asChild variant="pop"><Link href="/app/engagement/offres/nouvelle"><Plus />{t("new")}</Link></Button>;
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("listTitle")} lead={t("listLead")} action={New} />
      {rows.length === 0 ? <Empty icon={<Gift />} title={t("empty.title")} text={t("empty.text")} action={New} /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((o) => (
            <li key={o.id} className="grid">
              <Card className="grid content-start gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold [overflow-wrap:anywhere]">{o.title}</h2><StatusBadge kind="offer" status={o.status} /></div>
                <p className="tabular text-2xl font-bold">{f.number(o.discount, { maximumFractionDigits: 3 })} TND</p>
                <p className="text-sm text-muted-foreground">{t("meta", { issued: o.stats.issued, max: o.maxQuantity, redeemed: o.stats.redeemed })}</p>
                <p className="text-sm text-muted-foreground">{o.validFrom} → {o.validTo}</p>
                <div className="mt-1"><Button asChild variant="outline"><Link href={`/app/engagement/offres/${o.id}`}>{t("open")}</Link></Button></div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
