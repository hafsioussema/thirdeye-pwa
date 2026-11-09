import { ClipboardList, Plus } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Empty, StatusBadge } from "@/components/engagement/ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listSurveys } from "@/lib/engagement/surveys";

export const instant = false;
export const metadata = { title: "Enquêtes" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/engagement/enquetes" });
  const t = await getTranslations("Engagement.surveys");
  const f = await getFormatter();
  await connectDb();
  const rows = await listSurveys(user, {});
  const New = <Button asChild variant="pop"><Link href="/app/engagement/enquetes/nouvelle"><Plus />{t("new")}</Link></Button>;
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} action={New} />
      {rows.length === 0 ? <Empty icon={<ClipboardList />} title={t("empty.title")} text={t("empty.text")} action={New} /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.seriesId} className="grid">
              <Card className="grid content-start gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold [overflow-wrap:anywhere]">{r.head.title}</h2><StatusBadge kind="survey" status={r.head.status} /></div>
                <p className="text-sm text-muted-foreground">{t("meta", { n: r.head.questions.length, v: r.head.version, date: f.dateTime(new Date(r.head.updatedAt), { dateStyle: "medium" }) })}</p>
                {r.versions.length > 1 && <p className="text-sm text-muted-foreground">{t("versions", { list: r.versions.map((v) => `v${v.version} ${v.status}`).join(" · ") })}</p>}
                <div className="mt-1"><Button asChild variant="outline"><Link href={`/app/engagement/enquetes/${r.head.id}`}>{t("open")}</Link></Button></div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
