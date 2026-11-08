import { Receipt } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { CheckoutReturn } from "@/components/campaigns/checkout-return";
import { InvoiceCard } from "@/components/campaigns/invoice-card";
import { MoneyTabs } from "@/components/finance/money-tabs";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { financeSummary, hypermarketSummary, listInvoices, listInvoicesForHypermarket, paymentHistory } from "@/lib/campaigns/invoices";
import type { InvoiceView } from "@/lib/campaigns/schemas";
import { pspProvider } from "@/lib/campaigns/psp";
import { syncSpaces } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Paiements" };

/** The invoice filters, per side: the brand pays, the hypermarket confirms what it received. First = default. */
const FILTERS = {
  brand: ["open", "overdue", "paid", "all"],
  hypermarket: ["toConfirm", "open", "overdue", "paid", "all"],
} as const;
type Filter = (typeof FILTERS)["brand" | "hypermarket"][number];
const matches: Record<Filter, (i: InvoiceView) => boolean> = {
  toConfirm: (i) => i.payments.some((p) => p.status === "declared"),
  open: (i) => i.status !== "paid",
  overdue: (i) => i.status === "overdue",
  paid: (i) => i.status === "paid",
  all: () => true,
};

const pill = (current: boolean) =>
  cn("inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-medium transition-colors", current ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted");

/**
 * BF-22 to 26: the invoices (filtered in the URL) or the payment history, with the totals on top. The brand sees what
 * it has to pay and records its payments; the hypermarket sees the invoices of its stores and confirms or disputes
 * the payments the brands declared.
 */
export default async function Page({ searchParams }: PageProps<"/app/paiements">) {
  const user = await requireRole([Role.COMPANY, Role.HYPERMARKET], { next: "/app/paiements" });
  const side = user.role === Role.HYPERMARKET ? "hypermarket" : "brand";
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns.payments" });
  const ti = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns.invoices" });
  const sp = await searchParams;
  const view = sp.view === "history" ? "history" : "invoices";
  const filters: readonly Filter[] = FILTERS[side];
  const filter = filters.includes(sp.filter as Filter) ? (sp.filter as Filter) : filters[0];
  await connectDb();
  let all: InvoiceView[];
  if (side === "brand") {
    await syncSpaces(user); // marketplace answers since the last visit
    all = await listInvoices(user);
  } else {
    all = await listInvoicesForHypermarket(user);
  }
  const shown = all.filter(matches[filter]);
  const history = paymentHistory(all);
  const todayStr = dayString(today());
  const onlinePay = side === "brand" ? pspProvider() : null;
  // Back from Konnect's payment page. The id is only a pointer: the server checks it belongs to this brand.
  const checkoutId = side === "brand" && typeof sp.checkout === "string" && /^[a-f0-9]{24}$/i.test(sp.checkout) ? sp.checkout : null;

  let kpis: { label: string; value: string; note?: string; danger?: boolean }[];
  if (side === "brand") {
    const s = financeSummary(all);
    kpis = [
      { label: t("toPay"), value: formatTnd(s.toPay), note: t("openCount", { count: s.openCount }) },
      { label: t("overdue"), value: formatTnd(s.overdue), note: t("overdueCount", { count: s.overdueCount }), danger: s.overdueCount > 0 },
      { label: t("paidThisMonth"), value: formatTnd(s.paidThisMonth) },
    ];
  } else {
    const s = hypermarketSummary(all);
    kpis = [
      { label: t("hypermarket.toConfirm"), value: formatTnd(s.toConfirm), note: t("hypermarket.toConfirmCount", { count: s.toConfirmCount }) },
      { label: t("overdue"), value: formatTnd(s.overdue), note: t("overdueCount", { count: s.overdueCount }), danger: s.overdueCount > 0 },
      { label: t("hypermarket.receivedThisMonth"), value: formatTnd(s.receivedThisMonth) },
    ];
  }
  const filterLabel = (f: Filter) => (side === "hypermarket" ? t(`hypermarket.filters.${f}`) : t(`filters.${f as (typeof FILTERS)["brand"][number]}`));
  // The campaign page is the brand's: the hypermarket reads the campaign's name only.
  const campaignOf = (p: { campaignId: string; campaignName: string }) =>
    side === "brand" ? <Link href={`/app/campagnes/${p.campaignId}`} className="underline-offset-4 hover:underline">{p.campaignName}</Link> : p.campaignName;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <div className="grid gap-4">
        <PageHeader className="mb-0" title={side === "brand" ? t("title") : t("hypermarket.title")} lead={side === "brand" ? t("lead") : t("hypermarket.lead")} />
        {/* The brand reaches its budget and its invoices from one menu entry ("Argent"). */}
        {side === "brand" && <MoneyTabs current="invoices" />}
      </div>

      {checkoutId && <CheckoutReturn key={checkoutId} checkoutId={checkoutId} failed={sp.failed === "1"} />}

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
              {filters.map((f) => (
                <li key={f}><Link href={`/app/paiements?filter=${f}`} aria-current={f === filter ? "page" : undefined} className={pill(f === filter)}>{filterLabel(f)}</Link></li>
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
              {shown.map((i) => <li key={i.id} className="grid"><InvoiceCard invoice={i} today={todayStr} showCampaign side={side} onlinePay={onlinePay} /></li>)}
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
                {[t("colDate"), t("colInvoice"), t("colFor"), t("colMethod"), t("colStatus")].map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-medium">{h}</th>)}
                <th scope="col" className="px-4 py-3 text-end font-medium">{t("colAmount")}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="whitespace-nowrap px-4 py-3">{formatDay(p.paidOn)}</td>
                  <th scope="row" className="px-4 py-3 text-start font-medium tabular-nums">{p.number}</th>
                  <td className="px-4 py-3">{campaignOf(p)} · {p.standName}</td>
                  <td className="px-4 py-3">{ti(`methods.${p.method}`)}{p.reference ? ` · ${p.reference}` : ""}</td>
                  <td className={cn("px-4 py-3", p.status === "disputed" && "text-danger")}>{ti(`paymentStatus.${p.status}`)}</td>
                  <td className={cn("px-4 py-3 text-end font-semibold tabular-nums", p.status === "disputed" && "line-through")}>{formatTnd(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-border md:hidden">
            {history.map((p) => (
              <li key={p.id} className="grid gap-0.5 px-4 py-3 text-sm">
                <div className="flex justify-between gap-3"><span className="font-medium tabular-nums">{p.number}</span><span className={cn("font-semibold tabular-nums", p.status === "disputed" && "line-through")}>{formatTnd(p.amount)}</span></div>
                <span className="text-muted-foreground">{formatDay(p.paidOn)} · {ti(`methods.${p.method}`)}</span>
                <span className={cn(p.status === "disputed" && "text-danger")}>{ti(`paymentStatus.${p.status}`)}</span>
                <span>{p.campaignName} · {p.standName}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
