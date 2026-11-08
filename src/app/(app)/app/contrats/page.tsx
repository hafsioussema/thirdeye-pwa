import { FileSignature } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { ContractCard } from "@/components/campaigns/contract-card";
import { MoneyTabs } from "@/components/finance/money-tabs";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { chainConfigured } from "@/lib/campaigns/chain";
import { env } from "@/lib/env";
import { type ContractFilter, listContracts } from "@/lib/campaigns/contracts";
import { syncSpaces } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Contrats" };

const FILTERS: ContractFilter[] = ["open", "signed", "all"];

/**
 * Every stand contract of the caller, from the request to both signatures: the brand's own, or those of the
 * hypermarket's stores (it signs them too). The filter lives in the URL.
 */
export default async function Page({ searchParams }: PageProps<"/app/contrats">) {
  const user = await requireRole([Role.COMPANY, Role.HYPERMARKET], { next: "/app/contrats" });
  const side = user.role === Role.HYPERMARKET ? "hypermarket" : "brand";
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns.contracts" });
  const raw = (await searchParams).filter;
  const filter = FILTERS.includes(raw as ContractFilter) ? (raw as ContractFilter) : "open";
  await connectDb();
  if (side === "brand") await syncSpaces(user); // marketplace answers since the last visit
  const contracts = await listContracts(user, filter);
  const walletConnectProjectId = env().walletConnectProjectId ?? null;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <div className="grid gap-4">
        <PageHeader className="mb-0" title={t("title")} lead={side === "brand" ? t("lead") : t("leadHypermarket")} />
        {/* The brand reaches its contracts from "Argent", next to its budget and invoices. */}
        {side === "brand" && <MoneyTabs current="contracts" />}
      </div>

      <nav aria-label={t("filters.label")}>
        <ul className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <li key={f}>
              <Link
                href={`/app/contrats?filter=${f}`}
                aria-current={f === filter ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-medium transition-colors",
                  f === filter ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
                )}
              >
                {t(`filters.${f}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {contracts.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><FileSignature className="size-6" aria-hidden="true" /></span>
          <p className="max-w-[52ch] text-muted-foreground">{side === "brand" ? t("empty") : t("emptyHypermarket")}</p>
        </div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {contracts.map((c) => <li key={c.id} className="grid"><ContractCard contract={c} enabled={chainConfigured(c.chain)} showCampaign side={side} walletConnectProjectId={walletConnectProjectId} /></li>)}
        </ul>
      )}
    </div>
  );
}
