"use client";

import { CircleAlert, CircleCheck, Clock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { CheckoutStatusView } from "@/lib/campaigns/schemas";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

/** Konnect may take a few seconds to mark a card payment completed: asked again this many times, this far apart. */
const TRIES = 5;
const EVERY_MS = 3000;

type State = { kind: "checking" } | { kind: "error" } | { kind: "done"; result: CheckoutStatusView };

/**
 * Back from Konnect's payment page (?checkout=<id>): asks the server, which asks Konnect, where the payment stands.
 * Once it is paid the invoices are reloaded with the payment on them. `failed` = Konnect sent the brand back through
 * its "failure" URL; the status still comes from Konnect.
 */
export function CheckoutReturn({ checkoutId, failed }: { checkoutId: string; failed: boolean }) {
  const t = useTranslations("Campaigns.invoices.online");
  const router = useRouter();
  const [state, setState] = React.useState<State>({ kind: "checking" });

  React.useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check(attempt: number) {
      const r = await api(`/api/campaigns/checkouts/${checkoutId}`, { method: "POST" });
      if (stop) return;
      if (!r.ok) return setState({ kind: "error" });
      const result = r.data as CheckoutStatusView;
      if (result.status === "open" && !failed && attempt < TRIES) {
        timer = setTimeout(() => void check(attempt + 1), EVERY_MS);
        return;
      }
      setState({ kind: "done", result });
      if (result.status === "paid") router.refresh();
    }
    void check(1);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [checkoutId, failed, router]);

  const paid = state.kind === "done" && state.result.status === "paid";
  const waiting = state.kind === "checking";
  const message =
    state.kind === "checking"
      ? t("checking")
      : state.kind === "error"
        ? t("checkError")
        : state.result.status === "paid"
          ? t("paid", { amount: formatTnd(state.result.amount) })
          : state.result.status === "expired"
            ? t("expired")
            : failed
              ? t("failed")
              : t("stillOpen");

  return (
    <div
      role={waiting ? "status" : "alert"}
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 rounded-sm border px-4 py-3 text-sm",
        paid ? "border-success bg-success-soft text-success" : waiting ? "border-border bg-card" : "border-warning bg-warning-soft text-warning",
      )}
    >
      <p className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-0.5 [&_svg]:size-4">{paid ? <CircleCheck /> : waiting ? <Clock /> : <CircleAlert />}</span>
        {message}
      </p>
      {!waiting && <Link href="/app/paiements" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{t("close")}</Link>}
    </div>
  );
}
