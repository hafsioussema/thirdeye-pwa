import { getTranslations } from "next-intl/server";
import { OfflineSync } from "@/components/logistics/offline-sync";
import { ToastProvider } from "@/components/ui/toast";

/**
 * The logistics pages share one toast area, so a message ("3 pièces déplacées · Annuler") survives moving between them,
 * and one OfflineSync, which sends what waited on the phone and keeps the offline copy fresh.
 */
export default async function LogisticsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("App.logistics");
  return <ToastProvider closeLabel={t("toast.close")}><OfflineSync />{children}</ToastProvider>;
}
