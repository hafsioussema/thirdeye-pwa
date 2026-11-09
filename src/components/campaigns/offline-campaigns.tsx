"use client";

import { ArrowLeft, CloudOff, Paperclip, Plus, Wifi, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { useOnline } from "@/components/logistics/use-offline";
import { alertFor, EXPENSE_CATEGORIES, type ExpenseCategory, percentOf, RECEIPT_MAX_BYTES, RECEIPT_TYPES, sumTnd } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";
import { CampaignsOfflineSync } from "./campaigns-offline-sync";
import { formatDay, formatTnd, parseTnd } from "./format";
import { keepReceipt } from "./offline-receipts";
import type { OfflineCampaign } from "./offline-store";
import { queueExpense, useOfflineCampaigns } from "./use-campaigns-offline";

const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;
const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const todayStr = () => new Date().toISOString().slice(0, 10);

/**
 * A v4 UUID. crypto.randomUUID only exists on https or localhost; a phone testing over the LAN (http://192.168…) has
 * only getRandomValues, so the UUID is built from it there.
 */
function newBatchId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function Meter({ c }: { c: OfflineCampaign }) {
  const t = useTranslations("Campaigns");
  const percent = percentOf(c.spent, c.budget);
  return (
    <div className="grid gap-1.5">
      <span className="tabular-nums text-sm text-muted-foreground">{t("listBudget", { spent: formatTnd(c.spent), budget: formatTnd(c.budget), percent: percent.toLocaleString("fr-FR") })}</span>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-muted">
        <div className={cn("h-full rounded-pill", fill[alertFor(c.spent, c.budget, c.warnAt)])} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
    </div>
  );
}

/** Longest side of a receipt photo kept offline: still readable, a few hundred KB instead of a 4 to 12 MB camera shot. */
const PHOTO_MAX_SIDE = 1600;

/**
 * A camera photo made small enough to keep and send (JPEG, longest side PHOTO_MAX_SIDE). A PDF, or an image the phone
 * can't redraw, is kept as it is. Returns the file to keep, with its name and type.
 */
async function shrinkPhoto(file: File): Promise<{ file: Blob; name: string; type: string }> {
  // A small JPEG/PNG/WebP is kept as it is; any other image (an iPhone's HEIC) is redrawn as JPEG when the phone can.
  const accepted = (RECEIPT_TYPES as readonly string[]).includes(file.type);
  if (!file.type.startsWith("image/") || (accepted && file.size < 400 * 1024)) return { file, name: file.name, type: file.type };
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob || (accepted && blob.size >= file.size)) return { file, name: file.name, type: file.type };
    return { file: blob, name: `${file.name.replace(/\.[^.]+$/, "") || "justificatif"}.jpg`, type: "image/jpeg" };
  } catch {
    return { file, name: file.name, type: file.type };
  }
}

/**
 * Adds an expense on the phone; it waits in the queue and is sent when the connection comes back. A receipt photo (or
 * PDF) can go with it: kept in IndexedDB and attached right after the expense is sent.
 */
function OfflineExpenseForm({ campaignId, onDone }: { campaignId: string; onDone: () => void }) {
  const t = useTranslations("Campaigns");
  const [error, setError] = React.useState<string | null>(null);
  const [photo, setPhoto] = React.useState<File | null>(null);
  const [saving, setSaving] = React.useState(false);
  const photoInput = React.useRef<HTMLInputElement>(null);
  const today = todayStr();

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    // Any image (it may be redrawn as JPEG, see shrinkPhoto) or a PDF; the final type is checked again on saving.
    if (file && !file.type.startsWith("image/") && file.type !== "application/pdf") {
      e.target.value = "";
      setPhoto(null);
      return setError(t("expenses.receipt.badType"));
    }
    setPhoto(file);
  }

  function removePhoto() {
    setPhoto(null);
    if (photoInput.current) photoInput.current.value = "";
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const label = text("label");
    const amount = parseTnd(text("amount"));
    const spentOn = text("spentOn");
    if (!label) return setError(t("errors.label"));
    if (amount === null) return setError(t("errors.amount"));
    if (!spentOn || spentOn > today) return setError(t("errors.spentOn"));

    const batchId = newBatchId();
    let receipt: { name: string; type: string; size: number } | undefined;
    if (photo) {
      setSaving(true);
      const kept = await shrinkPhoto(photo);
      if (!(RECEIPT_TYPES as readonly string[]).includes(kept.type)) {
        setSaving(false);
        return setError(t("expenses.receipt.badType")); // an image this phone can't turn into JPEG
      }
      if (kept.file.size > RECEIPT_MAX_BYTES) {
        setSaving(false);
        return setError(t("expenses.receipt.tooLarge"));
      }
      try {
        await keepReceipt(batchId, kept);
      } catch {
        setSaving(false);
        return setError(t("offline.receiptKeepFailed")); // nothing queued: the brand can retry, or save without it
      }
      receipt = { name: kept.name, type: kept.type, size: kept.file.size };
    }
    queueExpense({ batchId, campaignId, category: text("category") as ExpenseCategory, label, amount, spentOn, ...(receipt && { receipt }), at: new Date().toISOString() });
    setSaving(false);
    onDone();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 rounded-md border border-border p-4">
      <h3 className="font-semibold">{t("offline.addTitle")}</h3>
      <p className="text-sm text-muted-foreground">{t("offline.addHint")}</p>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <Field id="off-label" name="label" required maxLength={120} autoComplete="off" label={t("expenses.label")} />
      <div className="grid gap-1.5">
        <Label htmlFor="off-category">{t("expenses.category")}</Label>
        <select id="off-category" name="category" defaultValue={EXPENSE_CATEGORIES[0]} className="min-h-12 rounded-sm border border-input bg-card px-3 text-base">
          {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field id="off-amount" name="amount" required inputMode="decimal" autoComplete="off" label={t("expenses.amount")} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
        <Field id="off-date" name="spentOn" type="date" required max={today} defaultValue={today} label={t("expenses.spentOn")} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="off-receipt">{t("offline.receipt")}</Label>
        {/* No `capture`: the phone offers the camera AND its gallery (a receipt photographed earlier). */}
        <input ref={photoInput} id="off-receipt" type="file" accept="image/*,application/pdf" onChange={pickPhoto} aria-describedby="off-receipt-hint"
          className="text-sm file:me-3 file:min-h-11 file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:font-medium" />
        <p id="off-receipt-hint" className="text-sm text-muted-foreground">{t("offline.receiptHint")}</p>
        {photo && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{photo.name}</span>
            <Button type="button" variant="ghost" size="sm" onClick={removePhoto}><X />{t("expenses.receipt.remove")}</Button>
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving} aria-busy={saving}><Plus />{saving ? t("offline.receiptSaving") : t("offline.addSave")}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>{t("expenses.keep")}</Button>
      </div>
    </form>
  );
}

/**
 * The campaigns without a network: the copy kept on the phone (campaigns, budgets, recent expenses), and new expenses
 * typed here wait on the phone until the connection comes back. Shown by the service worker instead of a campaign page.
 */
export function OfflineCampaigns() {
  const t = useTranslations("Campaigns");
  const data = useOfflineCampaigns();
  const online = useOnline();
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  // A full reload on purpose: this cached page leaves for the live app, which must be fetched from the network again.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const backToApp = React.useCallback(() => { window.location.href = "/app/campagnes"; }, []);
  const open = data?.campaigns.find((c) => c.id === openId) ?? null;
  const canAdd = open && (open.status === "draft" || open.status === "planned" || open.status === "active");

  return (
    <main className="mx-auto grid w-full max-w-3xl gap-5 px-4 py-6">
      <header className="grid gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><CloudOff className="size-6" aria-hidden="true" />{t("offline.title")}</h1>
        {data && <p className="text-sm text-muted-foreground">{t("offline.copyOf", { date: when.format(new Date(data.at)) })}</p>}
      </header>

      <CampaignsOfflineSync onBack={backToApp} />
      {online && (
        <Button variant="outline" className="justify-self-start" onClick={backToApp}><Wifi />{t("offline.backOnline")}</Button>
      )}

      {!data ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("offline.noCopy")}</p>
      ) : !open ? (
        data.campaigns.length === 0 ? (
          <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("offline.noCampaign")}</p>
        ) : (
          <ul className="grid gap-3">
            {data.campaigns.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => { setOpenId(c.id); setAdding(false); }} className="grid w-full gap-2 rounded-lg border border-border bg-card p-4 text-start hover:bg-muted/40">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold [overflow-wrap:anywhere]">{c.name}</span>
                    <Badge tone="neutral" className="shrink-0">{t(`status.${c.status}`)}</Badge>
                  </span>
                  <span className="text-sm text-muted-foreground">{c.client} · {c.missionLabel ?? t(`types.${c.type}`)} · {t("period", { from: formatDay(c.startsAt), to: formatDay(c.endsAt) })}</span>
                  <Meter c={c} />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <Card className="grid gap-4 p-4">
          <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setOpenId(null)}><ArrowLeft className="rtl:rotate-180" />{t("offline.allCampaigns")}</Button>
          <div className="grid gap-1">
            <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{open.name}</h2>
            <p className="text-sm text-muted-foreground">{open.client} · {open.missionLabel ?? t(`types.${open.type}`)} · {t("period", { from: formatDay(open.startsAt), to: formatDay(open.endsAt) })}</p>
          </div>
          <dl className="grid grid-cols-3 gap-3">
            {[
              { label: t("budgetView.planned"), value: formatTnd(open.budget) },
              { label: t("budgetView.spent"), value: formatTnd(open.spent) },
              { label: t("budgetView.remaining"), value: formatTnd(sumTnd([open.budget, -open.spent])) },
            ].map((k) => (
              <div key={k.label} className="grid gap-0.5"><dt className="text-sm text-muted-foreground">{k.label}</dt><dd className="font-bold tabular-nums">{k.value}</dd></div>
            ))}
          </dl>
          <Meter c={open} />

          {canAdd && (adding
            ? <OfflineExpenseForm campaignId={open.id} onDone={() => setAdding(false)} />
            : <Button className="justify-self-start" onClick={() => setAdding(true)}><Plus />{t("expenses.add")}</Button>)}

          <div className="grid gap-2">
            <h3 className="font-semibold">{t("expenses.title")}</h3>
            {open.expenses.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("expenses.empty")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {open.expenses.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                    <span className="grid gap-0.5">
                      <span className="font-medium [overflow-wrap:anywhere]">{e.label}</span>
                      <span className="text-sm text-muted-foreground">{t(`categories.${e.category}`)} · {formatDay(e.spentOn)}</span>
                      {e.pending && (
                        <span className="flex flex-wrap items-center gap-2">
                          <Badge tone="warning">{t("offline.pending")}</Badge>
                          {e.receipt && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Paperclip className="size-3.5" aria-hidden="true" />{t("offline.receiptWaiting")}</span>}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold tabular-nums">{formatTnd(e.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}
    </main>
  );
}
