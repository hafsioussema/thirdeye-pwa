"use client";

import { ArrowLeft, CircleCheck, Send, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { OPEN_REPAIR, REPAIR_STATUSES, updateRepairBody, type Repair, type RepairStatus } from "@/lib/logistics/schemas";
import { ListTools, MoneyField, plain, toCents } from "../inputs";
import { LLink } from "../nav";
import type { PlaceOption } from "../passport-actions";
import { RepairBadge } from "../repair-parts";
import { useOnlineOnly } from "../use-offline";
import { FieldError, useChecks } from "../validation";

const money = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const dayFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Tunis" });
const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

type RepairSort = "recent" | "oldest" | "cost";
const SORT: Record<RepairSort, (a: Repair, b: Repair) => number> = {
  recent: (a, b) => b.openedAt.localeCompare(a.openedAt),
  oldest: (a, b) => a.openedAt.localeCompare(b.openedAt),
  cost: (a, b) => (b.costCents ?? -1) - (a.costCents ?? -1),
};

/** Lot 6: the repair files, open ones first by default; what the fleet's repairs cost. */
export function RepairsView({ repairs, depots }: { repairs: Repair[]; depots: PlaceOption[] }) {
  const t = useTranslations("App.logistics");
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState<RepairStatus | "open" | "">("open");
  const [sort, setSort] = React.useState<RepairSort>("recent");
  const q = plain(query.trim());
  const shown = repairs
    .filter((r) => !status || (status === "open" ? OPEN_REPAIR.includes(r.status) : r.status === status))
    .filter((r) => !q || plain(`${r.code} ${r.name} ${r.problem} ${r.repairer}`).includes(q))
    .sort(SORT[sort]);
  const total = repairs.reduce((n, r) => n + (r.costCents ?? 0), 0);

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("title")}</LLink></Button>
      <PageHeader className="mb-0" title={t("repairs.title")} lead={t("repairs.lead")} />
      {total > 0 && <p className="tabular-nums font-medium">{t("repairs.total", { amount: money.format(total / 100) })}</p>}
      {repairs.length === 0 ? (
        <div className="grid gap-2 rounded-lg border border-dashed border-input bg-card p-6">
          <h2 className="text-xl font-semibold">{t("repairs.empty")}</h2>
          <p className="max-w-[56ch] text-muted-foreground">{t("repairs.emptyText")}</p>
        </div>
      ) : (
        <>
          <ListTools id="repairs" query={query} onQuery={setQuery} searchLabel={t("repairs.search")} sort={sort} onSort={setSort} sortLabel={t("repairs.sortLabel")}
            sorts={(["recent", "oldest", "cost"] as const).map((v) => ({ value: v, label: t(`repairs.sorts.${v}`) }))}>
            <label className="grid gap-1.5 text-sm font-medium">
              {t("repairs.statusLabel")}
              <select value={status} onChange={(e) => setStatus(e.target.value as RepairStatus | "open" | "")} className={inputClass}>
                <option value="open">{t("repairs.open_filter")}</option>
                <option value="">{t("repairs.all")}</option>
                {REPAIR_STATUSES.map((s) => <option key={s} value={s}>{t(`repairs.status.${s}`)}</option>)}
              </select>
            </label>
          </ListTools>
          {shown.length === 0 ? <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("repairs.noMatch")}</p> : (
            <ul className="grid gap-3">{shown.map((r) => <li key={r.id}><RepairCard repair={r} depots={depots} /></li>)}</ul>
          )}
        </>
      )}
    </div>
  );
}

function RepairCard({ repair: r, depots }: { repair: Repair; depots: PlaceOption[] }) {
  const t = useTranslations("App.logistics.repairs");
  const router = useRouter();
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const [repairer, setRepairer] = React.useState(r.repairer);
  const [cost, setCost] = React.useState(r.costCents === null ? "" : String(r.costCents / 100).replace(".", ","));
  const v = useChecks();
  const form = React.useRef<HTMLFormElement>(null);
  const [depotId, setDepotId] = React.useState(depots[0]?.id ?? "");
  const [closing, setClosing] = React.useState<"done" | "scrap" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const open = OPEN_REPAIR.includes(r.status);

  async function save(action?: "send" | "done" | "scrap") {
    const body = v.check(updateRepairBody, { repairer: repairer.trim(), costCents: toCents(cost), ...(action && { action }), ...(action === "done" && { depotId }) }, form.current);
    if (!body) return;
    setBusy(true);
    const res = await api(`/api/logistics/repairs/${r.id}`, { method: "PATCH", body });
    setBusy(false);
    setClosing(null);
    if (!res.ok) return toast({ tone: "error", text: t("error") });
    toast({ text: t(action ? `done_${action}` : "saved") });
    router.refresh();
  }

  return (
    <Card className="grid gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <LLink href={`/app/logistique/m/${r.code}`} className="font-semibold underline-offset-4 hover:underline">{r.name}</LLink>
          <span className="text-sm text-muted-foreground"><span className="font-mono tracking-wider">{r.code}</span> · {t("openedOn", { date: dayFmt.format(new Date(r.openedAt)) })}</span>
        </div>
        <RepairBadge status={r.status} />
      </div>
      <p>{r.problem}</p>
      {r.photoId && <a href={`/api/logistics/photos/${r.photoId}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-self-start font-medium text-primary underline underline-offset-4">{t("photo")}</a>}
      {r.orderId && <LLink href={`/app/logistique/commandes/${r.orderId}`} className="inline-flex min-h-11 items-center justify-self-start font-medium text-primary underline underline-offset-4">{t("fromReturn")}</LLink>}
      {open ? (
        <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); ifOnline(() => void save()); }} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">{t("repairer")}<input value={repairer} onChange={(e) => setRepairer(e.target.value)} maxLength={80} aria-invalid={v.has("repairer") || undefined} aria-describedby={`repairer-${r.id}-error`} className={inputClass} /><FieldError id={`repairer-${r.id}-error`} message={v.error("repairer")} /></label>
            <MoneyField id={`repair-cost-${r.id}`} label={t("cost")} value={cost} onChange={setCost} error={v.error("costCents", t("costError"))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={busy}>{t("save")}</Button>
            {r.status === "todo" && <Button type="button" disabled={busy} onClick={() => ifOnline(() => void save("send"))}><Send aria-hidden="true" />{t("send")}</Button>}
            <Button type="button" variant={closing === "done" ? "default" : "outline"} disabled={busy} aria-expanded={closing === "done"} onClick={() => setClosing(closing === "done" ? null : "done")}><CircleCheck aria-hidden="true" />{t("repaired")}</Button>
            <Button type="button" variant="ghost" className="text-danger" disabled={busy} aria-expanded={closing === "scrap"} onClick={() => setClosing(closing === "scrap" ? null : "scrap")}><XCircle aria-hidden="true" />{t("scrap")}</Button>
          </div>
          {closing === "done" && (
            <div className="grid gap-2 rounded-md bg-muted p-3">
              <label className="grid gap-1.5 text-sm font-medium">{t("backTo")}
                <select value={depotId} onChange={(e) => setDepotId(e.target.value)} aria-required="true" aria-invalid={v.has("depotId") || undefined} aria-describedby={`repair-depot-${r.id}-error`} className={inputClass}>{depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                <FieldError id={`repair-depot-${r.id}-error`} message={v.error("depotId")} />
              </label>
              <Button type="button" className="justify-self-start" disabled={busy} onClick={() => ifOnline(() => void save("done"))}>{t("repairedConfirm")}</Button>
            </div>
          )}
          {closing === "scrap" && (
            <div className="grid gap-2 rounded-lg border border-danger/40 bg-danger-soft p-3">
              <p className="text-sm font-medium">{t("scrapWarning")}</p>
              <Button type="button" variant="destructive" className="justify-self-start border border-danger/40" disabled={busy} onClick={() => ifOnline(() => void save("scrap"))}>{t("scrapConfirm")}</Button>
            </div>
          )}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">{[r.repairer, r.costCents !== null && `${money.format(r.costCents / 100)} TND`, r.closedAt && t("closedOn", { date: dayFmt.format(new Date(r.closedAt)) })].filter(Boolean).join(" · ")}</p>
      )}
    </Card>
  );
}
