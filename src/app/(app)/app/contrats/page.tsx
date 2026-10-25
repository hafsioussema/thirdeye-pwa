import { FileSignature } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { ContractCard } from "@/components/campaigns/contract-card";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { contractsConfigured } from "@/lib/campaigns/chain";
import { type ContractFilter, listContracts } from "@/lib/campaigns/contracts";
import { MARKETPLACE_IS_SAMPLE } from "@/lib/campaigns/marketplace";
import { syncSpaces } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Contrats" };

const FILTERS: ContractFilter[] = ["open", "signed", "all"];

/** Every stand contract of the brand, from the request to both signatures. The filter lives in the URL. */
export default async function Page({ searchParams }: PageProps<"/app/contrats">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/contrats" });
  const t = await getTranslations("Campaigns.contracts");
  const raw = (await searchParams).filter;
  const filter = FILTERS.includes(raw as ContractFilter) ? (raw as ContractFilter) : "open";
  await connectDb();
  await syncSpaces(user); // marketplace answers since the last visit
  const contracts = await listContracts(user, filter);
  const enabled = contractsConfigured();

  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      {MARKETPLACE_IS_SAMPLE && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Badge tone="info">{t("sampleBadge")}</Badge>{t("sample")}</p>
      )}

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
          <p className="max-w-[52ch] text-muted-foreground">{t("empty")}</p>
        </div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {contracts.map((c) => <li key={c.id} className="grid"><ContractCard contract={c} enabled={enabled} showCampaign /></li>)}
        </ul>
      )}
    </div>
  );
}
