import { Download, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Analytics } from "@/lib/engagement/analytics";
import { DEFINITIONS } from "@/lib/engagement/analytics";
import { DemoBanner, Section, Stat } from "./ui";

const NA = "-";

function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-3 flex-1 overflow-hidden rounded-pill bg-muted" aria-hidden="true"><div className="h-full rounded-pill bg-primary" style={{ width: `${Math.round(Math.min(1, value) * 100)}%` }} /></div>
      <span className="tabular w-24 text-end text-sm">{label}</span>
    </div>
  );
}

/** Server-rendered results: every rate comes with its counts, and zero denominators read "not available", never 0 %. */
export async function AnalyticsView({ data, query }: { data: Analytics; query: string }) {
  const t = await getTranslations("Engagement.analytics");
  const f = await getFormatter();
  const pct = (v: number | null) => (v === null ? t("notAvailable") : f.number(v, { style: "percent", maximumFractionDigits: 1 }));
  const rating = (v: number | null) => (v === null ? t("notAvailable") : `${f.number(v, { maximumFractionDigits: 2 })} / 5`);
  const T = data.totals;
  const exportHref = (format: string, kind = "summary") => `/api/engagement/analytics/export?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), format, kind })}`;

  return (
    <div className="grid gap-8">
      {data.demo && <DemoBanner />}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 sm:gap-3">
        <Stat label={t("kpi.sessions")} value={T.sessions} />
        <Stat label={t("kpi.responses")} value={T.responses} hint={t("kpi.responsesHint")} />
        <Stat label={t("kpi.issued")} value={T.couponsIssued} />
        <Stat label={t("kpi.redeemed")} value={T.couponsRedeemed} hint={t("kpi.notSales")} />
        <Stat label={t("kpi.rate")} value={pct(T.redemptionRate)} hint={T.couponsIssued ? t("kpi.rateHint", { redeemed: T.couponsRedeemed, issued: T.couponsIssued }) : t("kpi.rateNone")} />
        <Stat label={t("kpi.rating")} value={rating(T.avgRating)} hint={t("kpi.ratingHint", { n: T.ratingCount })} />
      </dl>
      {data.truncated && <p role="note" className="rounded-md bg-warning-soft p-3 text-sm text-warning">{t("truncated")}</p>}

      <Section title={t("compare.title")} lead={data.ratingComparability === "comparable" ? t("compare.comparable") : data.ratingComparability === "partial" ? t("compare.partial") : t("compare.none")}
        action={<div className="flex flex-wrap gap-2"><Button asChild variant="outline" size="sm"><Link href={exportHref("csv")} prefetch={false}><Download />CSV</Link></Button><Button asChild variant="outline" size="sm"><Link href={exportHref("pdf")} prefetch={false}><Download />PDF</Link></Button><Button asChild variant="outline" size="sm"><Link href={exportHref("csv", "responses")} prefetch={false}><Download />{t("exportResponses")}</Link></Button></div>}>
        {data.sessions.length === 0 ? <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("compare.empty")}</p> : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[44rem] text-start text-sm">
              <caption className="sr-only">{t("compare.caption")}</caption>
              <thead className="border-b border-border bg-muted text-muted-foreground">
                <tr>{(["session", "progress", "issued", "redeemed", "rate", "rating"] as const).map((k) => <th key={k} scope="col" className="px-3 py-2 text-start font-medium">{t(`compare.cols.${k}`)}</th>)}</tr>
              </thead>
              <tbody>
                {data.sessions.map((s) => (
                  <tr key={s.id} className="border-b border-border last:border-0 align-top">
                    <th scope="row" className="px-3 py-2 text-start font-medium"><Link className="underline underline-offset-4" href={`/app/engagement/seances/${s.id}`}>{s.name}</Link><span className="block text-xs font-normal text-muted-foreground">{s.storeName} · {s.city} · v{s.surveyVersion}</span></th>
                    <td className="px-3 py-2"><Bar value={s.progress} label={`${s.responses}/${s.target}`} /></td>
                    <td className="tabular px-3 py-2">{s.couponsIssued}</td>
                    <td className="tabular px-3 py-2">{s.couponsRedeemed}</td>
                    <td className="px-3 py-2">{s.redemptionRate === null ? <span className="text-muted-foreground">{t("notAvailable")}</span> : <Bar value={s.redemptionRate} label={`${pct(s.redemptionRate)}`} />}<span className="text-xs text-muted-foreground tabular">{t("compare.of", { a: s.couponsRedeemed, b: s.couponsIssued })}</span></td>
                    <td className="tabular px-3 py-2">{rating(s.avgRating)}<span className="block text-xs text-muted-foreground">{t("compare.ratingN", { n: s.ratingCount })}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {data.trend.length > 0 && (
        <Section title={t("trend.title")} lead={t("trend.lead")}>
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-start text-sm">
              <caption className="sr-only">{t("trend.caption")}</caption>
              <thead className="border-b border-border bg-muted text-muted-foreground"><tr>{(["day", "responses", "issued", "redemptions"] as const).map((k) => <th key={k} scope="col" className="px-3 py-2 text-start font-medium">{t(`trend.cols.${k}`)}</th>)}</tr></thead>
              <tbody>
                {data.trend.slice(-31).map((d) => {
                  const max = Math.max(...data.trend.map((x) => x.responses), 1);
                  return (
                    <tr key={d.day} className="border-b border-border last:border-0">
                      <th scope="row" className="px-3 py-2 text-start font-medium tabular">{d.day}</th>
                      <td className="px-3 py-2"><Bar value={d.responses / max} label={String(d.responses)} /></td>
                      <td className="tabular px-3 py-2">{d.couponsIssued}</td>
                      <td className="tabular px-3 py-2">{d.redemptions}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {data.distributions.length > 0 && (
        <Section title={t("dist.title")} lead={t("dist.lead")}>
          <div className="grid gap-3 md:grid-cols-2">
            {data.distributions.map((d) => (
              <Card key={`${d.questionId}-${d.versions.join()}`} className="grid gap-2">
                <h3 className="font-semibold [overflow-wrap:anywhere]">{d.prompt}</h3>
                <p className="text-xs text-muted-foreground">{t("dist.meta", { n: d.answered, versions: d.versions.map((v) => `v${v}`).join(", ") })}</p>
                <ul className="grid gap-1.5">
                  {d.options.map((o) => <li key={o.id} className="grid gap-0.5"><span className="text-sm [overflow-wrap:anywhere]">{o.label}</span><Bar value={o.share ?? 0} label={`${o.count} (${pct(o.share)})`} /></li>)}
                </ul>
              </Card>
            ))}
          </div>
        </Section>
      )}

      {data.anomalies.length > 0 && (
        <Section title={t("anomalies.title")} lead={t("anomalies.lead")}>
          <ul className="grid gap-2">
            {data.anomalies.map((a, i) => (
              <li key={i} className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{t(`anomalies.kind.${a.kind}`, { count: a.count, seconds: a.windowSeconds ?? 0, session: data.sessions.find((s) => s.id === a.sessionId)?.name ?? NA })}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <details className="rounded-lg border border-border bg-card p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">{t("definitions.title")}</summary>
        <dl className="mt-3 grid gap-3 text-sm">
          {DEFINITIONS.map((k) => <div key={k}><dt className="font-medium">{t(`definitions.${k}.term`)}</dt><dd className="text-muted-foreground">{t(`definitions.${k}.text`)}</dd></div>)}
        </dl>
      </details>
    </div>
  );
}
