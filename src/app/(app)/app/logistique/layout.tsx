import { getTranslations } from "next-intl/server";
import { ToastProvider } from "@/components/ui/toast";

/** The logistics pages share one toast area, so a message ("3 pièces déplacées · Annuler") survives moving between them. */
export default async function LogisticsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("App.logistics");
  return <ToastProvider closeLabel={t("toast.close")}>{children}</ToastProvider>;
}
