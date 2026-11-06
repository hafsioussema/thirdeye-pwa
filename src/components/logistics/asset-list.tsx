"use client";

import { ArrowRightLeft, ChevronRight, CloudUpload, Printer, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { moveAssetsBody, type Asset, type AssetStatus } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { ConditionBadge, StatusBadge } from "./badges";
import { LLink } from "./nav";
import { currentGps, DestinationFields, placesFor, useDestinationLabel, type PlaceOption } from "./passport-actions";
import { useMove } from "./use-move";
import { FieldError, useChecks } from "./validation";
import { useGpsPreference } from "./use-stored";

/**
 * The equipment as cards. Each card opens its passport; its checkbox selects it, and a bar at the bottom then moves or
 * prints the labels of every selected piece at once. Retired pieces (history only) cannot be selected. `pending`: codes
 * with a change still waiting on the phone.
 */
export function AssetList({ assets, places, title, pending }: { assets: Asset[]; places: PlaceOption[]; title: string; pending?: Set<string> }) {
  const t = useTranslations("App.logistics");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const dialog = React.useRef<HTMLDialogElement>(null);
  const selectable = assets.filter((a) => !a.retiredAt);
  // Pieces that left the list (moved away by a filter, retired) are dropped from the selection.
  const chosen = selectable.filter((a) => selected.has(a.code));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;

  const toggle = (code: string) => setSelected((s) => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });

  return (
    <section aria-labelledby="assets-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="assets-title" className="flex items-baseline gap-2 text-lg font-semibold">{title}<span className="tabular text-sm font-medium text-muted-foreground">{assets.length}</span></h2>
        {selectable.length > 1 && (
          <Button variant="ghost" size="sm" onClick={() => setSelected(allChosen ? new Set() : new Set(selectable.map((a) => a.code)))}>
            {allChosen ? t("select.none") : t("select.all")}
          </Button>
        )}
      </div>

      <ul className={cn("grid gap-2 sm:grid-cols-2 xl:grid-cols-3", chosen.length > 0 && "pb-20")}>
        {assets.map((a) => {
          const on = selected.has(a.code);
          return (
            <li key={a.id}>
              <Card className={cn("relative grid gap-2 p-4 transition-colors hover:bg-muted/40", on && "border-primary bg-muted/40")}>
                <div className="flex items-start gap-3 pe-6">
                  {!a.retiredAt && (
                    <label className="relative z-10 -m-2 grid size-11 shrink-0 cursor-pointer place-items-center">
                      <input type="checkbox" checked={on} onChange={() => toggle(a.code)} className="size-5 accent-[var(--color-primary)]" aria-label={t("select.one", { name: a.name, code: a.code })} />
                    </label>
                  )}
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">
                      <LLink href={`/app/logistique/m/${a.code}`} className="rounded-sm after:absolute after:inset-0 after:content-['']" aria-label={t("list.open", { name: a.name, code: a.code })}>{a.name}</LLink>
                    </h3>
                    <p className="text-sm text-muted-foreground">{t(`category.${a.category}`)} · <span className="font-mono tracking-wider">{a.code}</span></p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {a.retiredAt ? <span className="text-sm text-muted-foreground">{t("list.retired")}</span> : <StatusBadge status={a.status} label={t(`status.${a.status}`)} />}
                  {a.condition !== "good" && !a.retiredAt && <ConditionBadge condition={a.condition} label={t(`condition.${a.condition}`)} />}
                  {pending?.has(a.code) && <Badge tone="warning" icon={<CloudUpload />}>{t("list.pending")}</Badge>}
                </div>
                {!a.retiredAt && <p className="truncate text-sm text-muted-foreground">{a.place?.name ?? t("list.nowhere")}</p>}
                <ChevronRight className="absolute end-3 top-4 size-5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
              </Card>
            </li>
          );
        })}
      </ul>

      {chosen.length > 0 && (
        <div role="region" aria-label={t("select.bar")} className="fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 lg:bottom-6 lg:ps-[17rem] print:hidden">
          <div className="flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 shadow-lg">
            <p className="px-2 text-sm font-semibold" aria-live="polite">{t("select.count", { count: chosen.length })}</p>
            <div className="ms-auto flex flex-wrap gap-2">
              <Button size="sm" onClick={() => dialog.current?.showModal()}><ArrowRightLeft aria-hidden="true" />{t("select.move")}</Button>
              <Button size="sm" variant="outline" asChild><LLink href={`/app/logistique/etiquettes?codes=${chosen.map((a) => a.code).join(",")}`}><Printer aria-hidden="true" />{t("select.labels")}</LLink></Button>
              <Button size="sm" variant="ghost" aria-label={t("select.none")} onClick={() => setSelected(new Set())}><X aria-hidden="true" /><span className="max-sm:sr-only">{t("select.none")}</span></Button>
            </div>
          </div>
        </div>
      )}

      <MoveDialog dialog={dialog} codes={chosen.map((a) => a.code)} places={places} onDone={() => setSelected(new Set())} />
    </section>
  );
}

/** Where the selected pieces go, then one move (undoable from the toast). */
function MoveDialog({ dialog, codes, places, onDone }: { dialog: React.RefObject<HTMLDialogElement | null>; codes: string[]; places: PlaceOption[]; onDone: () => void }) {
  const t = useTranslations("App.logistics");
  const doMove = useMove();
  const label = useDestinationLabel(places);
  const [to, setTo] = React.useState<{ status: AssetStatus; placeId: string }>({ status: "site", placeId: placesFor("site", places)[0]?.id ?? "" });
  const [note, setNote] = React.useState("");
  const [withGps, setWithGps] = useGpsPreference();
  const [pending, setPending] = React.useState(false);
  const v = useChecks();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dest = { status: to.status, ...(to.placeId && { placeId: to.placeId }) };
    const body = v.check(moveAssetsBody, { codes, to: dest, ...(note.trim() && { note }) }, e.currentTarget);
    if (!body) return;
    setPending(true);
    const gps = withGps ? await currentGps() : undefined;
    const r = await doMove({ ...body, to: dest, ...(gps && { gps }) }, label(dest));
    setPending(false);
    if (r) { // moved, or kept on the phone until the network is back
      setNote("");
      dialog.current?.close();
      onDone();
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="bulk-move-title" className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-md sm:rounded-lg sm:border sm:border-border">
      <form onSubmit={submit} noValidate className="grid gap-4 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-3">
          <h2 id="bulk-move-title" className="text-xl font-semibold">{t("select.moveTitle", { count: codes.length })}</h2>
          <Button type="button" variant="ghost" size="icon" aria-label={t("add.cancel")} onClick={() => dialog.current?.close()}><X /></Button>
        </div>
        <DestinationFields idPrefix="bulk" status={to.status} placeId={to.placeId} places={places} onChange={(s, p) => setTo({ status: s, placeId: p })} />
        <FieldError id="bulk-to-error" message={v.error("to", t("passport.needPlace"))} />
        <label className="grid gap-1.5 text-sm font-medium">{t("passport.note")}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} aria-invalid={v.has("note") || undefined} aria-describedby="bulk-note-error" className="h-11 rounded-md border border-input bg-card px-3 text-base" /><FieldError id="bulk-note-error" message={v.error("note")} /></label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />{t("passport.gps")}
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("add.cancel")}</Button>
          <Button type="submit" disabled={pending || !codes.length}><ArrowRightLeft aria-hidden="true" />{t("scan.validate", { count: codes.length })}</Button>
        </div>
      </form>
    </dialog>
  );
}
