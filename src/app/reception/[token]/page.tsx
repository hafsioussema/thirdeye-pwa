import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PublicShell } from "@/components/logistics/public-shell";
import { ReceptionApp } from "@/components/logistics/views/reception-view";
import { ToastProvider } from "@/components/ui/toast";

export const metadata = { title: "Réception", robots: { index: false, follow: false } };

/**
 * Receiving a delivery (lot 4), from the QR of its delivery note, no account needed. A shell with no data: the delivery
 * is fetched with the link's token, so the service worker can keep this page for offline use (`/reception/offline?t=…`).
 */
export default async function Page() {
  const t = await getTranslations("App.logistics");
  return (
    <ToastProvider closeLabel={t("toast.close")}>
      <PublicShell><Suspense><ReceptionApp /></Suspense></PublicShell>
    </ToastProvider>
  );
}
