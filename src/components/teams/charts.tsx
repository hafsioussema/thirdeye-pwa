import { CalendarX, CircleCheck, Clock, UserX } from "lucide-react";
import type { Presence } from "@/lib/teams/attendance";
import { cn } from "@/lib/utils";

// Small charts for the attendance screens, drawn on the server (no chart library): a progress ring, the legend of the
// attendance colours, and a presence calendar. Colours are the theme's status tokens; every one comes with an icon or
// a sign and words, never colour alone.

const STATUS: Partial<Record<Presence, { bg: string; fg: string; sign: string; Icon: typeof CircleCheck }>> = {
  present: { bg: "bg-success", fg: "text-success-soft", sign: "✓", Icon: CircleCheck },
  late: { bg: "bg-warning", fg: "text-warning-soft", sign: "!", Icon: Clock },
  reported: { bg: "bg-info", fg: "text-info-soft", sign: "R", Icon: CalendarX },
  absent: { bg: "bg-danger", fg: "text-danger-soft", sign: "×", Icon: UserX },
  missing: { bg: "bg-danger-soft border border-dashed border-danger", fg: "text-danger", sign: "?", Icon: UserX },
};

/** A ring that fills to `value` %: the headline of a tile (attendance, punctuality, checked in today). */
export function Ring({ value, label, detail, tone = "primary", size = 112 }: { value: number | null; label: string; detail?: string; tone?: "primary" | "success" | "warning" | "danger"; size?: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(100, value));
  const stroke = { primary: "var(--primary)", success: "var(--success-fg)", warning: "var(--warning-fg)", danger: "var(--danger-fg)" }[tone];
  return (
    <figure className="grid justify-items-center gap-1 text-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--muted)" strokeWidth="9" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={stroke} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} className="motion-safe:transition-[stroke-dasharray] motion-safe:duration-700" />
        </svg>
        <span className="tabular absolute inset-0 grid place-items-center text-2xl font-bold">{value === null ? "-" : `${value}%`}</span>
      </div>
      <figcaption className="grid">
        <span className="text-sm font-semibold">{label}</span>
        {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
      </figcaption>
    </figure>
  );
}

/** The attendance colours with their icons and words. */
export function PresenceLegend({ labels, keys = ["present", "late", "reported", "absent"] }: { labels: Partial<Record<Presence, string>>; keys?: Presence[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {keys.map((k) => {
        const s = STATUS[k]!;
        return (
          <li key={k} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("grid size-4 place-items-center rounded-sm text-[10px] font-bold", s.bg, s.fg)}>{s.sign}</span>
            {labels[k]}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Who came on which day: one row per promoter, one cell per day, the cell's colour and sign giving the attendance
 * (empty when not working). A cell's title gives day and status; the rows scroll sideways inside the card on phones.
 */
export function PresenceCalendar({ rows, days, labels, locale = "en-GB", caption }: {
  rows: { id: string; name: string; href?: string; days: Record<string, Presence> }[];
  days: string[];
  labels: Partial<Record<Presence, string>>;
  locale?: string;
  caption: string;
}) {
  const head = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });
  const wd = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const d = (day: string) => new Date(`${day}T00:00:00Z`);
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card p-3">
      <table className="border-separate border-spacing-1 text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky start-0 z-10 min-w-28 bg-card pe-2 text-start font-semibold"><span className="sr-only">{caption}</span></th>
            {days.map((day) => (
              <th key={day} scope="col" className="w-6 text-center font-medium text-muted-foreground">
                <span className="block">{wd.format(d(day))}</span>
                <span className="tabular block">{head.format(d(day))}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row" className="sticky start-0 z-10 max-w-36 truncate bg-card pe-2 text-start text-sm font-medium">
                {r.href ? <a href={r.href} className="underline-offset-4 hover:underline">{r.name}</a> : r.name}
              </th>
              {days.map((day) => {
                const p = r.days[day];
                const s = p ? STATUS[p] : undefined;
                const text = `${full.format(d(day))}: ${p ? (labels[p] ?? "") : "-"}`;
                return (
                  <td key={day} className="p-0">
                    <span title={text} className={cn("grid size-6 place-items-center rounded-sm text-[11px] font-bold", s ? cn(s.bg, s.fg) : "bg-muted text-transparent")}>
                      <span aria-hidden="true">{s?.sign ?? "·"}</span>
                      <span className="sr-only">{text}</span>
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One person's last two weeks as a 7 by 2 grid, full width (promoter's record, member page): weekday, date and the
 * day's sign in each square; empty when they did not work.
 */
export function PresenceWeeks({ days, values, labels, locale = "en-GB", caption }: {
  days: string[];
  values: Record<string, Presence>;
  labels: Partial<Record<Presence, string>>;
  locale?: string;
  caption: string;
}) {
  const wd = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const dn = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const d = (day: string) => new Date(`${day}T00:00:00Z`);
  return (
    <figure className="grid gap-2 rounded-lg border border-border bg-card p-3">
      <figcaption className="text-sm font-semibold">{caption}</figcaption>
      <ol className="grid max-w-md grid-cols-7 gap-1.5">
        {days.map((day) => {
          const p = values[day];
          const s = p ? STATUS[p] : undefined;
          const text = `${full.format(d(day))}: ${p ? (labels[p] ?? "") : "-"}`;
          return (
            <li key={day} title={text} className={cn("grid aspect-square place-items-center rounded-md p-0.5 text-center leading-tight", s ? cn(s.bg, s.fg) : "bg-muted text-muted-foreground")}>
              <span aria-hidden="true" className="grid">
                <span className="text-[10px] capitalize">{wd.format(d(day)).replace(".", "")}</span>
                <span className="tabular text-sm font-bold">{dn.format(d(day))}</span>
                <span className="text-[11px] font-bold">{s?.sign ?? ""}</span>
              </span>
              <span className="sr-only">{text}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
