"use client";

import { useTranslations } from "next-intl";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import type { SpendingView } from "@/lib/campaigns/charts";
import { formatDay, formatShortDay, formatTnd } from "./format";

// Colours only through theme tokens, so dark mode follows. Charts are aria-hidden: each one has a summary and a table.
const tick = { fill: "var(--ink-muted)", fontSize: 12 };
const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 14, color: "var(--ink)" };
const kilo = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}k` : String(v));

function DataTable({ caption, head, rows }: { caption: string; head: [string, string]; rows: [string, string][] }) {
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">{caption}</summary>
      <table className="mt-2 w-full">
        <thead><tr className="text-muted-foreground"><th scope="col" className="py-1 text-start font-medium">{head[0]}</th><th scope="col" className="py-1 text-end font-medium">{head[1]}</th></tr></thead>
        <tbody>{rows.map(([k, v]) => <tr key={k} className="border-t border-border"><th scope="row" className="py-1.5 text-start font-normal">{k}</th><td className="tabular-nums py-1.5 text-end">{v}</td></tr>)}</tbody>
      </table>
    </details>
  );
}

const Empty = ({ text }: { text: string }) => <p className="rounded-md border border-dashed border-input p-4 text-sm text-muted-foreground">{text}</p>;

/** Cumulative spend week by week against the engaged budget (the dashed line). */
export function SpendTrendCard({ spending, budget }: { spending: SpendingView; budget: number }) {
  const t = useTranslations("Campaigns.charts");
  const spent = spending.weekly.at(-1)?.total ?? 0;
  return (
    <Card className="grid content-start gap-3" aria-labelledby="trend-title">
      <h2 id="trend-title" className="text-lg font-semibold">{t("trend")}</h2>
      {spending.weekly.length === 0 ? (
        <Empty text={t("empty")} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("trendSummary", { spent: formatTnd(spent), budget: formatTnd(budget) })}</p>
          <div className="h-60 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={spending.weekly} accessibilityLayer={false} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="week" tickLine={false} axisLine={false} tickFormatter={formatShortDay} tick={tick} minTickGap={16} />
                <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={kilo} tick={tick} domain={[0, (max: number) => Math.max(max, budget)]} />
                <Tooltip
                  cursor={{ stroke: "var(--border-strong)" }}
                  contentStyle={tooltipStyle}
                  labelFormatter={(w) => t("weekOf", { day: formatDay(String(w)) })}
                  formatter={(v) => [formatTnd(Number(v)), t("spentCol")]}
                />
                <ReferenceLine y={budget} stroke="var(--border-strong)" strokeDasharray="4 4" label={{ value: t("budgetLine"), position: "insideTopLeft", fill: "var(--ink-muted)", fontSize: 12 }} />
                <Area type="monotone" dataKey="total" strokeWidth={2} stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.12} dot={false} isAnimationActive={false} activeDot={{ r: 5, fill: "var(--primary)", stroke: "var(--surface)", strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <DataTable caption={t("table")} head={[t("weekCol"), t("spentCol")]} rows={spending.weekly.map((p) => [formatDay(p.week), formatTnd(p.total)])} />
        </>
      )}
    </Card>
  );
}

/** Where the money went: spend per category, in the fixed category order. */
export function SpendCategoryCard({ spending }: { spending: SpendingView }) {
  const t = useTranslations("Campaigns.charts");
  const tc = useTranslations("Campaigns.categories");
  const spent = spending.weekly.at(-1)?.total ?? 0;
  const categories = spending.byCategory.map((c) => ({ ...c, label: tc(c.category) }));
  return (
    <Card className="grid content-start gap-3" aria-labelledby="category-title">
      <h2 id="category-title" className="text-lg font-semibold">{t("category")}</h2>
      {spent === 0 ? (
        <Empty text={t("empty")} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("categorySummary", { spent: formatTnd(spent) })}</p>
          <div className="h-56 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={categories} layout="vertical" accessibilityLayer={false} margin={{ top: 0, right: 72, bottom: 0, left: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={88} tick={tick} />
                <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={tooltipStyle} formatter={(v) => [formatTnd(Number(v)), t("amountCol")]} />
                <Bar dataKey="spent" fill="var(--primary)" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}>
                  <LabelList dataKey="spent" position="right" formatter={(v) => formatTnd(Number(v))} style={{ fill: "var(--ink)", fontSize: 12 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <DataTable caption={t("table")} head={[t("categoryCol"), t("amountCol")]} rows={categories.map((c) => [c.label, formatTnd(c.spent)])} />
        </>
      )}
    </Card>
  );
}
