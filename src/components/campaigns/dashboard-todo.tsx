import { ChevronRight, CircleAlert, CircleCheck, Clock, FileSignature, Receipt, TrendingUp, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { alertFor, isAheadOfPace, percentOf, timeProgress } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

type Item = { key: string; href: string; text: string; tone: "danger" | "warning" | "info"; icon: React.ReactNode };

const toneClass = { danger: "text-danger", warning: "text-warning", info: "text-info" } as const;

/**
 * What needs the brand's attention, most urgent first: overdue invoices, contracts to sign, budgets over or near their
 * limit, spending running ahead of the calendar, invoices to pay, stands waiting for a hypermarket. Every item says
 * why (text + icon) and links to it.
 */
export function DashboardTodo({ campaigns, toSign, pending, finance, today }: {
  campaigns: CampaignView[]; toSign: number; pending: number; today: string;
  finance: { overdue: number; overdueCount: number; toPay: number; openCount: number };
}) {
  const t = useTranslations("Campaigns.dashboard");
  const items: Item[] = [];
  if (finance.overdueCount > 0) {
    items.push({ key: "overdue-invoices", href: "/app/paiements?filter=overdue", text: t("todoOverdueInvoices", { count: finance.overdueCount, amount: formatTnd(finance.overdue) }), tone: "danger", icon: <Receipt /> });
  } else if (finance.openCount > 0) {
    items.push({ key: "open-invoices", href: "/app/paiements", text: t("todoOpenInvoices", { count: finance.openCount, amount: formatTnd(finance.toPay) }), tone: "info", icon: <Receipt /> });
  }
  if (toSign > 0) items.push({ key: "sign", href: "/app/contrats?filter=open", text: t("contractsToSign", { count: toSign }), tone: "warning", icon: <FileSignature /> });
  for (const c of campaigns) {
    const percent = percentOf(c.spent, c.budget);
    const alert = alertFor(c.spent, c.budget, c.warnAt);
    const href = `/app/campagnes/${c.id}`;
    if (alert === "over") items.push({ key: `over-${c.id}`, href, text: t("todoOver", { name: c.name }), tone: "danger", icon: <CircleAlert /> });
    else if (alert === "warning") items.push({ key: `warn-${c.id}`, href, text: t("todoWarning", { name: c.name, percent: percent.toLocaleString("fr-FR") }), tone: "warning", icon: <TriangleAlert /> });
    else if (c.status === "active" && isAheadOfPace(percent, timeProgress(c.startsAt, c.endsAt, today).percent)) {
      items.push({ key: `pace-${c.id}`, href, text: t("todoAhead", { name: c.name }), tone: "info", icon: <TrendingUp /> });
    }
  }
  if (pending > 0) items.push({ key: "pending", href: "/app/contrats?filter=open", text: t("todoPending", { count: pending }), tone: "info", icon: <Clock /> });
  const order = { danger: 0, warning: 1, info: 2 };
  items.sort((a, b) => order[a.tone] - order[b.tone]);

  return (
    <Card className="grid content-start gap-2" aria-labelledby="todo-title">
      <h2 id="todo-title" className="text-lg font-semibold">{t("todoTitle")}</h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />{t("todoEmpty")}</p>
      ) : (
        <ul className="grid">
          {items.map((i) => (
            <li key={i.key} className="border-t border-border first:border-t-0">
              <Link href={i.href} className="flex min-h-11 items-center gap-2.5 rounded-sm py-2 text-sm hover:bg-muted">
                <span aria-hidden="true" className={cn("shrink-0 [&_svg]:size-5", toneClass[i.tone])}>{i.icon}</span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{i.text}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
