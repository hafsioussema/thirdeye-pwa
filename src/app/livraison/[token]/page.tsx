import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PublicShell } from "@/components/logistics/public-shell";
import { DriverApp } from "@/components/logistics/views/driver-view";
import { ToastProvider } from "@/components/ui/toast";

export const metadata = { title: "Tournée", robots: { index: false, follow: false } };

/**
 * The driver's page (lot 2), opened from a link without an account. A shell with no data: the run is fetched with the
 * link's token, so the service worker can keep this page for offline use (`/livraison/offline?t=…`).
 */
export default async function Page() {
  const t = await getTranslations("App.logistics");
  return (
    <ToastProvider closeLabel={t("toast.close")}>
      <PublicShell><Suspense><DriverApp /></Suspense></PublicShell>
    </ToastProvider>
  );
}
