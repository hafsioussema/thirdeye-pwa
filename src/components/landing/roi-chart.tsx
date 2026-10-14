"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type Point = { week: number; spend: number };

/** Cumulative spend. Colours come from CSS classes (theme tokens); `table` view lives next to it for screen readers. */
export function RoiChart({ data, weekLabel, spendLabel }: { data: Point[]; weekLabel: string; spendLabel: string }) {
  return (
    <div className="h-56 w-full" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="week" tickLine={false} axisLine={false} tickFormatter={(w) => `S${w}`} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} />
          <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v) => `${v / 1000}k`} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} />
          <Tooltip
            cursor={{ stroke: "var(--border-strong)" }}
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 14, color: "var(--ink)" }}
            labelFormatter={(w) => `${weekLabel} ${w}`}
            formatter={(v) => [`${Number(v).toLocaleString("fr-FR")} TND`, spendLabel]}
          />
          <Area type="monotone" dataKey="spend" strokeWidth={3} stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.16} dot={false} isAnimationActive={false} activeDot={{ r: 5, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
