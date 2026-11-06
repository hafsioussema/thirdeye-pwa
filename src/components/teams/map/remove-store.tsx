"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { MapStore } from "@/lib/teams/map";

/**
 * Remove a store from the shared catalog, offered to whoever added it, on the store's card and inside its plan.
 * While promoters work there that day the button stays visible but disabled, with the reason next to it: the store
 * would come back from their assignments anyway. Removing asks once, since every project manager loses it.
 */
export function RemoveStore({ store, onRemoved }: { store: MapStore; onRemoved?: () => void }) {
  const t = useTranslations("App.teams.map.remove");
  const router = useRouter();
  const hintId = React.useId();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const id = store.catalog?.mine ? store.catalog.id : null;
  if (!id) return null;
  const blocked = store.members.length;

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await api(`/api/stores/${id}`, { method: "DELETE" });
    setBusy(false);
    if (r.ok || r.status === 404) {
      setConfirming(false);
      onRemoved?.();
      startTransition(() => router.refresh());
    } else setError(r.network ? t("errors.network") : t("errors.generic"));
  }

  return (
    <div className="grid gap-1">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{t("confirm", { store: store.name })}</p>
          <Button size="sm" variant="destructive" disabled={busy} onClick={remove}>{t("yes")}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>{t("cancel")}</Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="justify-self-start"
          disabled={blocked > 0}
          aria-describedby={blocked ? hintId : undefined}
          onClick={() => setConfirming(true)}
        >
          <Trash2 />{t("button")}<span className="sr-only">: {store.name}</span>
        </Button>
      )}
      {blocked > 0 && <p id={hintId} className="text-sm text-muted-foreground">{t("blocked", { count: blocked })}</p>}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
