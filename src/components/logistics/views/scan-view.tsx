"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { LLink } from "../nav";
import type { PlaceOption } from "../passport-actions";
import { Scanner } from "../scanner";

/** `initialPlaceId` (from a place's page) preselects where the scanned pieces go. */
export function ScanView({ places, initialPlaceId }: { places: PlaceOption[]; initialPlaceId?: string }) {
  const t = useTranslations("App.logistics");
  return (
    <div className="grid max-w-5xl gap-4">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("scan.back")}</LLink></Button>
      <PageHeader className="mb-0" title={t("scan.title")} lead={t("scan.lead")} />
      <Scanner places={places} initialPlaceId={initialPlaceId} />
    </div>
  );
}
