import { CircleCheck, Clock, Plus, Radio, TrendingUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { RoiChart } from "@/components/landing/roi-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { campaigns, spendSeries } from "@/lib/sample";
import { CampaignCard } from "./campaign-card";
import { PageHeader } from "./page-header";

const fmt = new Intl.NumberFormat("fr-FR");
const statusTone = { live: "success", pending: "warning", done: "neutral" } as const;
const statusIcon = { live: <Radio key="l" />, pending: <Clock key="p" />, done: <CircleCheck key="d" /> };

/** Hypermarket dashboard. Numbers are illustrative until bookings exist in the backend; brands get BrandDashboard. */
export async function Dashboard({ name, locale = "fr" }: { name: string; locale?: "fr" | "en" }) {
  const t = await getTranslations({ locale, namespace: "App.dash" });
  const sample = (await getTranslations({ locale, namespace: "App" }))("sample");
  const kpis = [
    { label: t("kpis.budget"), value: fmt.format(24000), unit: "TND" },
    { label: t("kpis.spent"), value: fmt.format(18400), unit: "TND" },
    { label: t("kpis.bookings"), value: "6", unit: "" },
    { label: t("kpis.roi"), value: "× 2,6", unit: "" },
  ];
  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader title={`${t("hello")} ${name.split(" ")[0]}`} lead={sample} action={<Button variant="pop"><Plus />{t("newCampaign")}</Button>} />

      <section aria-label={t("kpisLabel")}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {kpis.map((k) => (
            <Card key={k.label} className="grid gap-1 p-4 sm:p-5">
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className="tabular whitespace-nowrap text-2xl font-bold xl:text-3xl">{k.value}<span className="ms-1 text-sm font-medium text-muted-foreground">{k.unit}</span></dd>
            </Card>
          ))}
        </dl>
      </section>

      <Card className="grid gap-4" aria-labelledby="chart-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="chart-title" className="text-lg font-semibold">{t("chart")}</h2>
          <Badge tone="success" icon={<TrendingUp />}>{t("trendUp", { value: "12 %" })}</Badge>
        </div>
        <p className="sr-only">{t("chartSummary")}</p>
        <RoiChart data={spendSeries} weekLabel={t("week")} spendLabel={t("spend")} />
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">{t("table")}</summary>
          <table className="mt-2 w-full">
            <thead><tr className="text-muted-foreground"><th scope="col" className="py-1 text-start font-medium">{t("week")}</th><th scope="col" className="py-1 text-end font-medium">{t("spend")}</th></tr></thead>
            <tbody>{spendSeries.map((d) => <tr key={d.week} className="border-t border-border"><td className="py-1.5">{d.week}</td><td className="tabular py-1.5 text-end">{fmt.format(d.spend)} TND</td></tr>)}</tbody>
          </table>
        </details>
      </Card>

      <section aria-labelledby="camp-title" className="grid gap-3">
        <h2 id="camp-title" className="text-lg font-semibold">{t("campaigns")}</h2>
        {/* >= lg (sidebar layout): a table; below: cards, one column on phones and two on tablets (no horizontal scroll) */}
        <div className="hidden overflow-hidden rounded-lg border border-border bg-card lg:block">
          <table className="w-full text-start">
            <thead className="bg-muted text-sm text-muted-foreground">
              <tr>{[t("name"), t("store"), t("period"), t("budgetCol"), t("status")].map((h, i) => <th key={h} scope="col" className={`px-4 py-3 font-medium ${i === 3 ? "text-end" : "text-start"}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <th scope="row" className="px-4 py-3 text-start font-semibold">{c.name}</th>
                  <td className="px-4 py-3">{c.store}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{c.from} - {c.to}</td>
                  <td className="tabular whitespace-nowrap px-4 py-3 text-end">{fmt.format(c.budget)} TND</td>
                  <td className="px-4 py-3"><Badge tone={statusTone[c.status]} icon={statusIcon[c.status]}>{t(`statuses.${c.status}`)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:hidden">
          {campaigns.map((c) => (
            <li key={c.id}><CampaignCard name={c.name} meta={`${c.store} · ${c.from} - ${c.to}`} budget={c.budget} statusLabel={t(`statuses.${c.status}`)} tone={statusTone[c.status]} icon={statusIcon[c.status]} /></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
