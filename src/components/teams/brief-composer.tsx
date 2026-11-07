"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

type Target = "team" | "store" | "promoter";

/** Writes a brief to the whole team, the promoters of one store or one promoter. The server works out who receives it. */
export function BriefComposer({ stores, promoters }: { stores: { key: string; name: string; count: number }[]; promoters: { id: string; name: string }[] }) {
  const t = useTranslations("App.teams.briefs");
  const router = useRouter();
  const [target, setTarget] = React.useState<Target>("team");
  const [store, setStore] = React.useState(stores[0]?.key ?? "");
  const [promoter, setPromoter] = React.useState(promoters[0]?.id ?? "");
  const [text, setText] = React.useState("");
  const [state, setState] = React.useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [, startTransition] = React.useTransition();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setState("sending");
    const r = await api("/api/teams/briefs", {
      method: "POST",
      body: { target, text: text.trim(), ...(target === "store" && { store }), ...(target === "promoter" && { promoterId: promoter }) },
    });
    if (!r.ok) return setState("failed");
    setText("");
    setState("sent");
    startTransition(() => router.refresh());
  }

  const options: { key: Target; label: string; disabled: boolean }[] = [
    { key: "team", label: t("toTeam", { count: promoters.length }), disabled: !promoters.length },
    { key: "store", label: t("toStore"), disabled: !stores.length },
    { key: "promoter", label: t("toPromoter"), disabled: !promoters.length },
  ];

  return (
    <form onSubmit={send} className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{t("new")}</h2>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("to")}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {options.map((o) => (
            <label key={o.key} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", target === o.key ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card", o.disabled && "opacity-50")}>
              <input type="radio" name="brief-target" value={o.key} checked={target === o.key} disabled={o.disabled} onChange={() => setTarget(o.key)} className="size-4 accent-[var(--color-primary)]" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      {target === "store" && (
        <div className="grid gap-1.5">
          <label htmlFor="brief-store" className="text-sm font-medium">{t("store")}</label>
          <select id="brief-store" value={store} onChange={(e) => setStore(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-base">
            {stores.map((s) => <option key={s.key} value={s.key}>{t("storeOption", { name: s.name, count: s.count })}</option>)}
          </select>
        </div>
      )}
      {target === "promoter" && (
        <div className="grid gap-1.5">
          <label htmlFor="brief-promoter" className="text-sm font-medium">{t("promoter")}</label>
          <select id="brief-promoter" value={promoter} onChange={(e) => setPromoter(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-base">
            {promoters.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
      <div className="grid gap-1.5">
        <label htmlFor="brief-text" className="text-sm font-medium">{t("text")}</label>
        <textarea id="brief-text" rows={3} maxLength={500} value={text} onChange={(e) => { setText(e.target.value); setState("idle"); }} placeholder={t("placeholder")} className="rounded-md border border-input bg-card px-3 py-2 text-base" />
        <p className="text-xs text-muted-foreground">{t("hint", { count: 500 - text.length })}</p>
      </div>
      <p role="status" aria-live="polite" className={cn("text-sm", state === "failed" ? "font-medium text-danger" : "text-success")}>{state === "sent" ? t("sent") : state === "failed" ? t("failed") : ""}</p>
      <Button type="submit" variant="pop" className="justify-self-start" disabled={!text.trim() || state === "sending"} aria-busy={state === "sending"}><Send />{state === "sending" ? t("sending") : t("send")}</Button>
    </form>
  );
}
