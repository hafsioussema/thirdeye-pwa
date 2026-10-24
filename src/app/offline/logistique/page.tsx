import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { OfflineLogistics } from "@/components/logistics/offline-logistics";
import { ToastProvider } from "@/components/ui/toast";

export const metadata = { title: "Logistique hors ligne" };

/**
 * Kept by the service worker and shown instead of a logistics page that can't load without a network. The page holds
 * no data, so caching it is safe: everything comes from the copy kept on the phone (removed at logout).
 */
export default async function Page() {
  const t = await getTranslations("App.logistics");
  return (
    <ToastProvider closeLabel={t("toast.close")}>
      <main id="main" className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Suspense><OfflineLogistics /></Suspense>
      </main>
    </ToastProvider>
  );
}
