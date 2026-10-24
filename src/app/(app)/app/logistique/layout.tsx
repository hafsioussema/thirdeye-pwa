import { getTranslations } from "next-intl/server";
import { LogisticsFrame } from "@/components/logistics/logistics-frame";
import { OfflineSync } from "@/components/logistics/offline-sync";
import { ToastProvider } from "@/components/ui/toast";

/**
 * The logistics pages share one toast area, so a message ("3 pièces déplacées · Annuler") survives moving between them;
 * one OfflineSync (the connection pill, sending what waited on the phone, the offline copy); and one LogisticsFrame,
 * which swaps in the offline view of the same page when the connection drops.
 */
export default async function LogisticsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("App.logistics");
  return <ToastProvider closeLabel={t("toast.close")}><OfflineSync /><LogisticsFrame>{children}</LogisticsFrame></ToastProvider>;
}
