"use client";

import { useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LogisticsStats } from "@/lib/logistics/stats";
import { COST_SERIES, monthName } from "./dashboard-series";

// Colours only through theme tokens, in one fixed order, so dark mode follows. The chart is aria-hidden: its card has a
// summary and a table. Loaded on demand: recharts is not needed by the rest of the module.
const tick = { fill: "var(--ink-muted)", fontSize: 12 };
const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 14, color: "var(--ink)" };
const tnd = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const kilo = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}k` : String(v));

/** Costs month by month, stacked by kind; a 2 px gap in the surface colour keeps the segments apart. */
export default function CostChart({ monthly }: { monthly: LogisticsStats["costs"]["monthly"] }) {
  const t = useTranslations("App.logistics.dashboard");
  const data = monthly.map((m) => ({ month: m.month, transport: m.transport / 100, repair: m.repair / 100, loss: m.loss / 100 }));
  return (
    <div className="h-60 w-full" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="35%" maxBarSize={72}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tickFormatter={monthName} tick={tick} minTickGap={12} />
          <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={kilo} tick={tick} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }} contentStyle={tooltipStyle} labelFormatter={(m) => monthName(String(m))}
            formatter={(v, name) => [`${tnd.format(Number(v))} TND`, t(`kinds.${name as "transport" | "repair" | "loss"}`)]}
          />
          {COST_SERIES.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId="cost" fill={s.color} stroke="var(--surface)" strokeWidth={2} radius={i === COST_SERIES.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
