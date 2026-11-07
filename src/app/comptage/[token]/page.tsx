import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PublicShell } from "@/components/logistics/public-shell";
import { CountApp } from "@/components/logistics/views/count-view";
import { ToastProvider } from "@/components/ui/toast";

export const metadata = { title: "Comptage", robots: { index: false, follow: false } };

/**
 * Counting a site's products (lot 5), from the QR stuck on the stand, no account needed. A shell with no data: the site
 * is fetched with the link's token, so the service worker can keep this page for offline use (`/comptage/offline?t=…`).
 */
export default async function Page() {
  const t = await getTranslations("App.logistics");
  return (
    <ToastProvider closeLabel={t("toast.close")}>
      <PublicShell><Suspense><CountApp /></Suspense></PublicShell>
    </ToastProvider>
  );
}
