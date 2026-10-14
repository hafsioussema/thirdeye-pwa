import { TrendingUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { RoiChart, type Point } from "./roi-chart";

const data: Point[] = [
  { week: 1, spend: 1800 }, { week: 2, spend: 4200 }, { week: 3, spend: 7900 },
  { week: 4, spend: 11200 }, { week: 5, spend: 14600 }, { week: 6, spend: 18400 },
];
const fmt = new Intl.NumberFormat("fr-FR");

export async function Roi() {
  const t = await getTranslations("Landing.roi");
  const kpis = [
    { label: t("budget"), value: fmt.format(24000), unit: t("unit") },
    { label: t("spent"), value: fmt.format(18400), unit: t("unit") },
    { label: t("visits"), value: "42", unit: "" },
    { label: t("roi"), value: "× 2,6", unit: "" },
  ];
  return (
    <section aria-labelledby="roi-title" className="rounded-lg bg-muted px-5 py-14 sm:px-10 sm:py-20">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <div className="grid content-start gap-4">
          <h2 id="roi-title" className="max-w-[18ch] text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-tight">{t("title")}</h2>
          <p className="max-w-[46ch] text-lg">{t("lead")}</p>
        </div>
        <figure className="grid gap-5 rounded-lg border border-border bg-card p-5 text-card-foreground sm:p-6" aria-describedby="roi-summary">
          <figcaption className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{t("chartTitle")}</span>
            <Badge tone="success" icon={<TrendingUp />}>{t("trend")}</Badge>
          </figcaption>
          <p id="roi-summary" className="sr-only">{t("a11y")}</p>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {kpis.map((k) => (
              <div key={k.label} className="grid gap-1">
                <dt className="text-sm text-muted-foreground">{k.label}</dt>
                <dd className="tabular text-2xl font-bold">{k.value}<span className="ms-1 text-sm font-medium text-muted-foreground">{k.unit}</span></dd>
              </div>
            ))}
          </dl>
          <RoiChart data={data} weekLabel={t("week")} spendLabel={t("spend")} />
          <details className="group text-sm">
            <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-sm font-medium text-primary underline underline-offset-4">{t("table")}</summary>
            <table className="mt-2 w-full text-start">
              <thead><tr className="text-muted-foreground"><th scope="col" className="py-1 pe-4 text-start font-medium">{t("week")}</th><th scope="col" className="py-1 text-end font-medium">{t("spend")}</th></tr></thead>
              <tbody>{data.map((d) => (<tr key={d.week} className="border-t border-border"><td className="py-1.5">{d.week}</td><td className="tabular py-1.5 text-end">{fmt.format(d.spend)} {t("unit")}</td></tr>))}</tbody>
            </table>
          </details>
          <p className="text-sm text-muted-foreground">{t("example")}</p>
        </figure>
      </div>
    </section>
  );
}
