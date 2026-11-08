import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { Role } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "budget", href: "/app/finance" },
  { key: "invoices", href: "/app/paiements" },
  { key: "contracts", href: "/app/contrats" },
] as const;

/**
 * The brand's money in one place ("Argent"): the budget (Finance), the stand invoices with their payments, and the stand
 * contracts they come from. Three pages, one entry in the menu; these tabs move between them.
 */
export async function MoneyTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  const t = await getTranslations({ locale: await userLocale(Role.COMPANY), namespace: "Finance.money" }); // brand-only tabs
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-1 border-b border-border">
        {TABS.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={tab.key === current ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-4 text-sm font-medium",
                tab.key === current ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(tab.key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
