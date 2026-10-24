"use client";

import { Archive } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { useOnlineOnly } from "./use-offline";

/**
 * Archive an empty place, in two steps (the first tap asks, the second archives). The API refuses a place that still
 * holds equipment. `afterArchive` runs instead of a refresh (e.g. to leave the place's own page).
 */
export function ArchivePlaceButton({ id, name, afterArchive, wide = false }: { id: string; name: string; afterArchive?: () => void; wide?: boolean }) {
  const t = useTranslations("App.logistics.places");
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const ifOnline = useOnlineOnly();
  const ask = () => ifOnline(() => setConfirming(true));

  React.useEffect(() => {
    if (!confirming) return;
    const reset = window.setTimeout(() => setConfirming(false), 6000);
    return () => window.clearTimeout(reset);
  }, [confirming]);

  async function archive() {
    const r = await api<{ code?: string }>(`/api/logistics/places/${id}`, { method: "PATCH", body: { archived: true } });
    if (r.ok) return afterArchive ? afterArchive() : router.refresh();
    setConfirming(false);
    setError(r.data?.code === "PLACE_NOT_EMPTY" ? t("notEmpty") : t("error"));
  }

  return (
    <div className="grid justify-items-end gap-1">
      {confirming ? (
        <Button variant="destructive" size="sm" onClick={archive}><Archive aria-hidden="true" />{t("confirmArchive")}</Button>
      ) : wide ? (
        <Button variant="outline" onClick={ask}><Archive aria-hidden="true" />{t("archiveShort")}</Button>
      ) : (
        <Button variant="ghost" size="icon" aria-label={t("archive", { name })} onClick={ask}><Archive /></Button>
      )}
      {error && <p role="alert" className="max-w-[24ch] text-end text-sm text-danger">{error}</p>}
    </div>
  );
}
