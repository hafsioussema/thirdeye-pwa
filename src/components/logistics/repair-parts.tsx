"use client";

import { CircleCheck, CircleDashed, Hammer, Wrench, X, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { openRepairBody, type RepairStatus } from "@/lib/logistics/schemas";
import { useOnlineOnly } from "./use-offline";
import { useChecks } from "./validation";

const LOOK = {
  todo: { tone: "warning", Icon: CircleDashed },
  at_repairer: { tone: "info", Icon: Hammer },
  done: { tone: "success", Icon: CircleCheck },
  scrapped: { tone: "danger", Icon: XCircle },
} as const;

/** A repair file's state, in words and with an icon (never colour alone). */
export function RepairBadge({ status }: { status: RepairStatus }) {
  const t = useTranslations("App.logistics.repairs.status");
  const { tone, Icon } = LOOK[status];
  return <Badge tone={tone} icon={<Icon />}>{t(status)}</Badge>;
}

/** Open a repair file from a piece's passport. */
export function OpenRepairDialog({ code }: { code: string }) {
  const t = useTranslations("App.logistics.repairs");
  const router = useRouter();
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [round, setRound] = React.useState(0);
  const v = useChecks();
  const [pending, setPending] = React.useState(false);

  function open() {
    v.clear();
    setRound((n) => n + 1);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const repairer = String(f.get("repairer") ?? "").trim();
    const body = v.check(openRepairBody, { problem: String(f.get("problem") ?? ""), ...(repairer && { repairer }) }, e.currentTarget);
    if (!body) return;
    setPending(true);
    const r = await api(`/api/logistics/assets/${code}/repairs`, { method: "POST", body });
    setPending(false);
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    dialog.current?.close();
    toast({ text: t("opened") });
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={() => ifOnline(open)}><Wrench aria-hidden="true" />{t("open")}</Button>
      <dialog ref={dialog} aria-labelledby="open-repair-title" className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border">
        <form key={round} onSubmit={submit} noValidate className="grid gap-4 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="open-repair-title" className="text-xl font-semibold">{t("openTitle", { code })}</h2>
            <Button type="button" variant="ghost" size="icon" aria-label={t("cancel")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          <Field id="repair-problem" name="problem" label={t("problem")} aria-required="true" maxLength={280} error={v.error("problem", t("problemError"))} />
          <Field id="repair-repairer" name="repairer" label={t("repairer")} maxLength={80} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending}>{t("openConfirm")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
