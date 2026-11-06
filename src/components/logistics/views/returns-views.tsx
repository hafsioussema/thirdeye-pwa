"use client";

import { ArrowLeft, CalendarClock, ChevronRight, RotateCcw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import { ACTIVE_ORDER, createReturnBody, type Order, type OrderStatus } from "@/lib/logistics/delivery-schemas";
import { returnable, type Returnable } from "@/lib/logistics/returns";
import { OrderBadge } from "../badges";
import { ListTools, plain } from "../inputs";
import { LLink, useLogisticsNav } from "../nav";
import type { PlaceOption } from "../passport-actions";
import { useOnlineOnly } from "../use-offline";
import { FieldError, useChecks } from "../validation";
import { shortDay } from "./orders-views";

const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";
const isReturn = (o: Order) => o.kind === "return";

type ReturnSort = "due" | "site" | "pieces";

/** Lot 6: what is still on site and should come back, the returns on their way, and those back at the depot. */
export function ReturnsView({ orders, depots }: { orders: Order[]; depots: PlaceOption[] }) {
  const t = useTranslations("App.logistics");
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<ReturnSort>("due");
  const today = new Date().toISOString().slice(0, 10);
  const q = plain(query.trim());
  const match = (o: Order) => !q || plain(`${o.number} ${o.site.name} ${o.site.city} ${o.depot.name}`).includes(q);
  const toCollect = returnable(orders, today)
    .filter((r) => match(r.order))
    .sort((a, b) => (sort === "site" ? a.order.site.name.localeCompare(b.order.site.name, "fr") : sort === "pieces" ? b.pieces.length - a.pieces.length : 0));
  const active = orders.filter((o) => isReturn(o) && ACTIVE_ORDER.includes(o.status) && match(o));
  const back = orders.filter((o) => isReturn(o) && (o.status === "delivered" || o.status === "delivered_issues") && match(o)).reverse();
  const nothing = !toCollect.length && !active.length && !back.length;

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("title")}</LLink></Button>
      <PageHeader className="mb-0" title={t("returns.title")} lead={t("returns.lead")} />
      <ListTools id="returns" query={query} onQuery={setQuery} searchLabel={t("returns.search")} sort={sort} onSort={setSort} sortLabel={t("returns.sortLabel")}
        sorts={(["due", "site", "pieces"] as const).map((v) => ({ value: v, label: t(`returns.sorts.${v}`) }))} />

      {nothing && <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{q ? t("returns.noMatch") : t("returns.empty")}</p>}

      {toCollect.length > 0 && (
        <section aria-labelledby="collect-title" className="grid gap-3">
          <h2 id="collect-title" className="text-lg font-semibold">{t("returns.toCollect")}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {toCollect.map((r) => <li key={r.order.id}><CollectCard item={r} depots={depots} /></li>)}
          </ul>
        </section>
      )}
      {active.length > 0 && <ReturnList id="active" title={t("returns.active")} orders={active} />}
      {back.length > 0 && <ReturnList id="back" title={t("returns.back")} orders={back} />}
    </div>
  );
}

function ReturnList({ id, title, orders }: { id: string; title: string; orders: Order[] }) {
  const t = useTranslations("App.logistics");
  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3">
      <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {orders.map((o) => (
          <li key={o.id}>
            <Card className="relative grid gap-2 p-4 transition-colors hover:bg-muted/40">
              <h3 className="pe-6 font-semibold"><LLink href={`/app/logistique/commandes/${o.id}`} className="rounded-sm after:absolute after:inset-0 after:content-['']">{o.site.name}</LLink></h3>
              <p className="text-sm text-muted-foreground"><span className="font-mono tracking-wider">{o.number}</span> · {t("returns.pickup", { date: shortDay(o.from), depot: o.depot.name })} · {t("returns.count", { count: o.picked.length })}</p>
              <div><OrderBadge status={o.status} label={t(`returns.status.${o.status as Exclude<OrderStatus, "draft" | "confirmed" | "preparing">}`)} /></div>
              <ChevronRight className="absolute end-3 top-4 size-5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A delivered order with pieces still on site: when to pick them up, and where they come back to. */
function CollectCard({ item: { order, pieces, ended }, depots }: { item: Returnable; depots: PlaceOption[] }) {
  const t = useTranslations("App.logistics");
  const go = useLogisticsNav();
  const ifOnline = useOnlineOnly();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [depotId, setDepotId] = React.useState(order.depot.id);
  const [error, setError] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const v = useChecks();
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(false);
    const body = v.check(createReturnBody, { date: String(new FormData(e.currentTarget).get("date") ?? ""), depotId }, e.currentTarget);
    if (!body) return;
    setPending(true);
    const r = await api<Order>(`/api/logistics/orders/${order.id}/return`, { method: "POST", body });
    setPending(false);
    if (!r.ok) { v.fromServer(r.data); return setError(true); }
    dialog.current?.close();
    go(`/app/logistique/commandes/${r.data.id}`);
  }

  return (
    <Card className="grid h-full content-start gap-2 p-4">
      <h3 className="font-semibold">{order.site.name}</h3>
      <p className="text-sm text-muted-foreground"><span className="font-mono tracking-wider">{order.number}</span> · {t("returns.count", { count: pieces.length })}</p>
      <p className={ended ? "flex items-center gap-1.5 text-sm font-medium text-warning" : "flex items-center gap-1.5 text-sm text-muted-foreground"}>
        <CalendarClock className="size-4 shrink-0" aria-hidden="true" />{t(ended ? "returns.ended" : "returns.until", { date: shortDay(order.to) })}
      </p>
      <Button variant={ended ? "default" : "outline"} className="justify-self-start" onClick={() => ifOnline(() => { setError(false); v.clear(); dialog.current?.showModal(); })}><RotateCcw aria-hidden="true" />{t("returns.create")}</Button>
      <dialog ref={dialog} aria-labelledby={`return-${order.id}`} className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border">
        <form onSubmit={submit} noValidate className="grid gap-4 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id={`return-${order.id}`} className="text-xl font-semibold">{t("returns.createTitle", { site: order.site.name })}</h2>
            <Button type="button" variant="ghost" size="icon" aria-label={t("tours.form.close")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          <ul className="grid gap-1 text-sm">{pieces.map((a) => <li key={a.id}><span className="font-mono tracking-wider">{a.code}</span> {a.name}</li>)}</ul>
          <label className="grid gap-1.5 text-sm font-medium">{t("returns.date")}
            <input type="date" name="date" aria-required="true" aria-invalid={v.has("date") || undefined} aria-describedby={`return-date-${order.id}-error`} min={today} defaultValue={today} className={inputClass} />
            <FieldError id={`return-date-${order.id}-error`} message={v.error("date")} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">{t("returns.depot")}
            <select value={depotId} onChange={(e) => setDepotId(e.target.value)} aria-invalid={v.has("depotId") || undefined} aria-describedby={`return-depot-${order.id}-error`} className={inputClass}>{depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <FieldError id={`return-depot-${order.id}-error`} message={v.error("depotId")} />
          </label>
          {error && <p role="alert" className="text-sm font-medium text-danger">{t("returns.error")}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("tours.form.cancel")}</Button>
            <Button type="submit" disabled={pending}>{t("returns.createConfirm")}</Button>
          </div>
        </form>
      </dialog>
    </Card>
  );
}
