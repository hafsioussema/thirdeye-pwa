import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export async function generateMetadata() {
  const t = await getTranslations("App.offline");
  return { title: t("hubTitle") };
}

// This shell contains no account data. Every module reads only its own saved copy on this device.
export default async function OfflinePage() {
  const t = await getTranslations("App.offline");
  const modules = [
    ["engagement", "/offline/engagement"], ["campaigns", "/offline/campagnes"],
    ["logistics", "/offline/logistique"], ["plans", "/offline/plans"],
    ["offers", "/app/missions/disponibles"], ["applications", "/app/mes-candidatures"], ["profile", "/app/profil"],
  ] as const;
  return (
    <main id="main" className="mx-auto grid min-h-dvh w-full max-w-3xl content-start gap-6 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] sm:px-6">
      <div className="grid gap-2"><h1 className="text-3xl font-bold">{t("hubTitle")}</h1><p className="text-muted-foreground">{t("hubHint")}</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        {modules.map(([key, href]) => <Card key={key} className="min-w-0 gap-2 p-4">
          <h2 className="font-semibold">{t(`modules.${key}.title`)}</h2>
          <p className="text-sm text-muted-foreground">{t(`modules.${key}.hint`)}</p>
          <Button asChild variant="outline" className="mt-3 w-full whitespace-normal text-center"><a href={href}>{t(`modules.${key}.title`)}</a></Button>
        </Card>)}
      </div>
      <p className="text-sm text-muted-foreground">{t("limits")}</p>
      {/* Full navigation retries the server instead of reusing an offline RSC payload. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <Button asChild className="justify-self-start"><a href="/app">{t("return")}</a></Button>
    </main>
  );
}
