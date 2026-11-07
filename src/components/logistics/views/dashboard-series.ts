/** The cost series in their fixed order, shared by the chart (loaded on demand) and its legend and table. */
export const COST_SERIES = [
  { key: "transport", color: "var(--chart-1)" },
  { key: "repair", color: "var(--chart-2)" },
  { key: "loss", color: "var(--chart-3)" },
] as const;

export const monthName = (m: string) => new Intl.DateTimeFormat("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00.000Z`));
