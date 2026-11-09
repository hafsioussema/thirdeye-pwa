"use client";

import { FlaskConical } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { api } from "@/lib/client/api";
import type { ExperimentResults } from "@/lib/engagement/experiments";
import { ErrorText, Section, useApiError } from "./ui";

/**
 * Both variants side by side. Every rate comes with the counts behind it, the difference is only shown when both sides have
 * data, and nothing here claims statistical significance: with small samples it says to treat the result as a hint.
 */
export function ExperimentResultsPanel({ sessionId, labels }: { sessionId: string; labels: { name: string; labelA: string; labelB: string } }) {
  const t = useTranslations("Engagement.experiment");
  const f = useFormatter();
  const apiError = useApiError();
  const [data, setData] = React.useState<ExperimentResults | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    api<ExperimentResults>(`/api/engagement/sessions/${sessionId}/experiment`).then((r) => {
      if (!live) return;
      if (r.ok) setData(r.data);
      else setError(apiError(r));
    });
    return () => { live = false; };
  }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = (v: number | null) => (v === null ? t("notAvailable") : f.number(v, { style: "percent", maximumFractionDigits: 1 }));
  const rating = (v: number | null) => (v === null ? t("notAvailable") : `${f.number(v, { maximumFractionDigits: 2 })} / 5`);
  const signed = (v: number | null, unit: string) => (v === null ? t("notAvailable") : `${v > 0 ? "+" : ""}${f.number(v, { maximumFractionDigits: 2 })} ${unit}`);

  return (
    <Section id="experiment" title={t("title", { name: labels.name })} lead={t("lead", { a: labels.labelA, b: labels.labelB })}>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p role="status" className="text-muted-foreground">{t("loading")}</p>}
      {data && (
        <div className="grid gap-3">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[32rem] text-start text-sm">
              <caption className="sr-only">{t("caption")}</caption>
              <thead className="border-b border-border bg-muted text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t("cols.variant")}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t("cols.responses")}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t("cols.issued")}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t("cols.rate")}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t("cols.rating")}</th>
                </tr>
              </thead>
              <tbody>
                {data.variants.map((v) => (
                  <tr key={v.key} className="border-b border-border last:border-0 align-top">
                    <th scope="row" className="px-3 py-2 text-start font-medium">{v.key} · {v.label}<span className="block text-xs font-normal text-muted-foreground">{t("version", { n: v.surveyVersion })}</span></th>
                    <td className="tabular px-3 py-2">{v.responses}</td>
                    <td className="tabular px-3 py-2">{v.couponsIssued}</td>
                    <td className="tabular px-3 py-2">{pct(v.redemptionRate)}<span className="block text-xs text-muted-foreground">{t("of", { a: v.couponsRedeemed, b: v.couponsIssued })}</span></td>
                    <td className="tabular px-3 py-2">{rating(v.avgRating)}<span className="block text-xs text-muted-foreground">{t("ratingN", { n: v.ratingCount })}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="grid gap-2 rounded-lg border border-border bg-card p-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">{t("diff.rate")}</dt><dd className="tabular font-semibold">{signed(data.difference.redemptionPoints, t("diff.points"))}</dd></div>
            <div><dt className="text-muted-foreground">{t("diff.rating")}</dt><dd className="tabular font-semibold">{signed(data.difference.ratingPoints, t("diff.stars"))}</dd></div>
          </dl>
          <p role="note" className="flex items-start gap-2 rounded-md bg-muted p-3 text-sm"><FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{data.smallSample ? t("small", { n: data.minSample }) : t("noSignificance")} {data.smallSample && t("noSignificance")}</p>
        </div>
      )}
    </Section>
  );
}
