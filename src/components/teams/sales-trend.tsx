"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Units sold per day, one series (primary colour), rounded tops, tooltip. Hidden from screen readers: the totals and the list say the same. */
export function SalesTrend({ data, label, height = 200 }: { data: { day: string; sales: number }[]; label: string; height?: number }) {
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div className="w-full" style={{ height }} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} tickFormatter={(d) => day.format(new Date(`${d}T00:00:00Z`))} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 12, color: "var(--ink)" }}
            labelFormatter={(d) => long.format(new Date(`${d}T00:00:00Z`))}
            formatter={(v) => [Number(v), label]}
          />
          <Bar dataKey="sales" fill="var(--primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
