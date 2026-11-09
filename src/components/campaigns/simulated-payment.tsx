"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";

/** The two answers of the simulated payment page (PSP_MODE=mock): paid or failed, then back to the payments page. */
export function SimulatedPayment({ checkoutId }: { checkoutId: string }) {
  const t = useTranslations("Campaigns.invoices.simulation");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [pending, setPending] = React.useState<"completed" | "failed" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function answer(result: "completed" | "failed") {
    setError(null);
    setPending(result);
    const r = await api(`/api/campaigns/checkouts/${checkoutId}/simulate`, { method: "POST", body: { result } });
    const returnUrl = (r.data as { returnUrl?: string } | null)?.returnUrl;
    if (r.ok && returnUrl) return router.push(returnUrl);
    setPending(null);
    setError(r.network ? tc("errors.network") : r.status === 409 ? t("closed") : tc("errors.generic"));
  }

  return (
    <div className="grid gap-2">
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <Button onClick={() => answer("completed")} disabled={pending !== null} aria-busy={pending === "completed"}>
        <CircleCheck />{t("succeed")}
      </Button>
      <Button variant="outline" onClick={() => answer("failed")} disabled={pending !== null} aria-busy={pending === "failed"}>
        <CircleX />{t("fail")}
      </Button>
    </div>
  );
}
