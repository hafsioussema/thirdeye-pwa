import { Receipt } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { InvoiceCard } from "@/components/campaigns/invoice-card";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { financeSummary, type InvoiceFilter, listInvoices, paymentHistory } from "@/lib/campaigns/invoices";
import { syncSpaces } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Paiements" };

const FILTERS: InvoiceFilter[] = ["open", "overdue", "paid", "all"];
const pill = (current: boolean) =>
  cn("inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-medium transition-colors", current ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted");

/** BF-22 to 26: the brand's invoices (filtered in the URL) or its financial history, with the totals on top. */
export default async function Page({ searchParams }: PageProps<"/app/paiements">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/paiements" });
  const t = await getTranslations("Campaigns.payments");
  const ti = await getTranslations("Campaigns.invoices");
  const sp = await searchParams;
  const view = sp.view === "history" ? "history" : "invoices";
  const filter = FILTERS.includes(sp.filter as InvoiceFilter) ? (sp.filter as InvoiceFilter) : "open";
  await connectDb();
  await syncSpaces(user); // marketplace answers since the last visit
  const all = await listInvoices(user);
  const summary = financeSummary(all);
  const shown = all.filter((i) => filter === "all" || (filter === "open" ? i.status !== "paid" : i.status === filter));
  const history = paymentHistory(all);
  const todayStr = dayString(today());

  const kpis = [
    { label: t("toPay"), value: formatTnd(summary.toPay), note: t("openCount", { count: summary.openCount }) },
    { label: t("overdue"), value: formatTnd(summary.overdue), note: t("overdueCount", { count: summary.overdueCount }), danger: summary.overdueCount > 0 },
    { label: t("paidThisMonth"), value: formatTnd(summary.paidThisMonth) },
  ];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />

      <section aria-label={t("label")}>
        <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
          {kpis.map((k) => (
            <Card key={k.label} className="grid content-start gap-1 p-3 sm:p-5">
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className={cn("text-xl font-bold tabular-nums sm:text-2xl", k.danger && "text-danger")}>{k.value}</dd>
              {k.note && <dd className="text-xs text-muted-foreground">{k.note}</dd>}
            </Card>
          ))}
        </dl>
      </section>

      <nav aria-label={t("views.label")}>
        <ul className="flex flex-wrap gap-2 border-b border-border pb-3">
          {(["invoices", "history"] as const).map((v) => (
            <li key={v}>
              <Link href={v === "history" ? "/app/paiements?view=history" : "/app/paiements"} aria-current={v === view ? "page" : undefined} className={pill(v === view)}>{t(`views.${v}`)}</Link>
            </li>
          ))}
        </ul>
      </nav>

      {view === "invoices" ? (
        <>
          <nav aria-label={t("filters.label")}>
            <ul className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <li key={f}><Link href={`/app/paiements?filter=${f}`} aria-current={f === filter ? "page" : undefined} className={pill(f === filter)}>{t(`filters.${f}`)}</Link></li>
              ))}
            </ul>
          </nav>
          {all.length === 0 ? (
            <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
              <span className="grid size-12 place-items-center rounded-pill bg-muted"><Receipt className="size-6" aria-hidden="true" /></span>
              <p className="max-w-[52ch] text-muted-foreground">{ti("empty")}</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("noMatch")}</p>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {shown.map((i) => <li key={i.id} className="grid"><InvoiceCard invoice={i} today={todayStr} showCampaign /></li>)}
            </ul>
          )}
        </>
      ) : history.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("historyEmpty")}</p>
      ) : (
        <Card className="p-0">
          {/* >= md: a table; below: a list (no horizontal scroll on phones) */}
          <table className="hidden w-full text-sm md:table">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                {[t("colDate"), t("colInvoice"), t("colFor"), t("colMethod")].map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-medium">{h}</th>)}
                <th scope="col" className="px-4 py-3 text-end font-medium">{t("colAmount")}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="whitespace-nowrap px-4 py-3">{formatDay(p.paidOn)}</td>
                  <th scope="row" className="px-4 py-3 text-start font-medium tabular-nums">{p.number}</th>
                  <td className="px-4 py-3"><Link href={`/app/campagnes/${p.campaignId}`} className="underline-offset-4 hover:underline">{p.campaignName}</Link> · {p.standName}</td>
                  <td className="px-4 py-3">{ti(`methods.${p.method}`)}{p.reference ? ` · ${p.reference}` : ""}</td>
                  <td className="px-4 py-3 text-end font-semibold tabular-nums">{formatTnd(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-border md:hidden">
            {history.map((p) => (
              <li key={p.id} className="grid gap-0.5 px-4 py-3 text-sm">
                <div className="flex justify-between gap-3"><span className="font-medium tabular-nums">{p.number}</span><span className="font-semibold tabular-nums">{formatTnd(p.amount)}</span></div>
                <span className="text-muted-foreground">{formatDay(p.paidOn)} · {ti(`methods.${p.method}`)}</span>
                <span>{p.campaignName} · {p.standName}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
