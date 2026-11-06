"use client";

import { Camera, CircleAlert, CircleCheck, Circle, FileText, LoaderCircle, Sparkles, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { idbDel, idbGet, idbSet } from "@/lib/client/idb";
import type { DeliveryNote, PhotoKind, ReceptionView } from "@/lib/logistics/delivery-schemas";
import type { AssetCondition } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { currentGps } from "../passport-actions";
import { shrinkPhoto, useLinkToken } from "../public-shell";
import { QrScanBox, type Beep, type ScanFeedback } from "../qr-camera";
import { useOnline } from "../use-offline";
import { useGpsPreference } from "../use-stored";
import { NumberStepper } from "../inputs";
import { shortDay } from "./orders-views";

type LocalPhoto = { localId: string; kind: PhotoKind; dataUrl: string; serverId?: string };
type Damage = { note: string; photo?: LocalPhoto };
/** A reception waiting on the phone (made offline): its photos are sent first, then the confirmation, once. */
type Pending = {
  batchId: string; photos: LocalPhoto[]; checked: string[]; extra: string[]; damaged: { code: string; note: string; photo?: string }[];
  supplies?: { supplyId: string; counted: number }[]; by: string; note: string; gps?: { lat: number; lng: number; accuracy?: number };
};
const num = new Intl.NumberFormat("fr-FR");

const whenFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";
const viewKey = (token: string) => `reception.view.${token}`;
const pendingKey = (token: string) => `reception.pending.${token}`;

function readCache(token: string): ReceptionView | null {
  try { return JSON.parse(localStorage.getItem(viewKey(token)) ?? "null"); } catch { return null; }
}

/** Sends a waiting reception: photos without a server id first (saved as they go), then the confirmation. */
async function sendPending(token: string, p: Pending): Promise<{ ok: true; view: ReceptionView } | { ok: false; later: boolean }> {
  for (const photo of p.photos) {
    if (photo.serverId) continue;
    const r = await api<{ id: string }>(`/api/logistics/reception/${token}/photos`, { method: "POST", body: { kind: photo.kind, contentType: "image/jpeg", data: photo.dataUrl.split(",")[1] } });
    if (!r.ok) return { ok: false, later: retryLater(r) };
    photo.serverId = r.data.id;
    await idbSet(pendingKey(token), p); // a photo sent once is not sent again
  }
  const id = (localId?: string) => p.photos.find((x) => x.localId === localId)?.serverId;
  const r = await api<ReceptionView>(`/api/logistics/reception/${token}/confirm`, {
    method: "POST",
    body: {
      batchId: p.batchId, checked: p.checked, extra: p.extra,
      damaged: p.damaged.map((d) => ({ code: d.code, ...(d.note && { note: d.note }), ...(id(d.photo) && { photoId: id(d.photo) }) })),
      photoIds: p.photos.filter((x) => x.kind !== "damage").flatMap((x) => x.serverId ?? []),
      ...(p.supplies?.length && { supplies: p.supplies }),
      ...(p.gps && { gps: p.gps }), ...(p.by && { by: p.by }), ...(p.note && { note: p.note }),
    },
  });
  if (!r.ok) return { ok: false, later: retryLater(r) };
  await idbDel(pendingKey(token));
  return { ok: true, view: r.data };
}

/**
 * Lot 4: receiving a delivery on site, from the QR of its delivery note (no account). Scan each piece (or tick it), report
 * damage with a photo, photograph the stand and the paper note (the AI can read its lines), then confirm. Works offline:
 * the reception waits on the phone and is sent, once, when the network is back.
 */
export function ReceptionApp() {
  const t = useTranslations("App.logistics.reception");
  const ti = useTranslations("App.logistics");
  const toast = useToast();
  const token = useLinkToken();
  const online = useOnline();
  const [view, setView] = React.useState<ReceptionView | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "invalid">("loading");
  const [checked, setChecked] = React.useState<Set<string>>(new Set());
  const [extra, setExtra] = React.useState<string[]>([]);
  const [damaged, setDamaged] = React.useState<Map<string, Damage>>(new Map());
  const [photos, setPhotos] = React.useState<LocalPhoto[]>([]);
  const [by, setBy] = React.useState(() => {
    try { return localStorage.getItem("reception.by") ?? ""; } catch { return ""; } // the name used last time
  });
  const [note, setNote] = React.useState("");
  const [withGps, setWithGps] = useGpsPreference();
  const [ai, setAi] = React.useState<DeliveryNote | "reading" | "unavailable" | null>(null);
  const [sending, setSending] = React.useState(false);
  const [waiting, setWaiting] = React.useState(false); // a reception kept on the phone
  const [last, setLast] = React.useState<ScanFeedback | null>(null);
  const [counted, setCounted] = React.useState<Map<string, number>>(new Map()); // consumables (lot 5), by product
  const [checks, setChecks] = React.useState<Map<string, "busy" | "error" | { condition: AssetCondition; summary: string }>>(new Map());

  const load = React.useCallback(async () => {
    if (!token) return; // shown as invalid below
    const r = await api<ReceptionView>(`/api/logistics/reception/${token}`);
    if (r.ok) {
      setView(r.data);
      setState("ready");
      try { localStorage.setItem(viewKey(token), JSON.stringify(r.data)); } catch { /* not kept */ }
    } else if (r.network) {
      const cached = readCache(token);
      setView(cached);
      setState(cached ? "ready" : "invalid");
    } else setState("invalid");
  }, [token]);

  const flush = React.useCallback(async () => {
    if (!token) return;
    const p = await idbGet<Pending>(pendingKey(token));
    if (!p) return setWaiting(false);
    setWaiting(true);
    if (!navigator.onLine) return;
    const out = await sendPending(token, p);
    if (out.ok) { setWaiting(false); setView(out.view); toast({ text: t("done") }); }
    else if (!out.later) { setWaiting(false); await idbDel(pendingKey(token)); toast({ tone: "error", text: t("error") }); void load(); }
  }, [load, t, toast, token]);

  React.useEffect(() => {
    queueMicrotask(() => void load().then(flush)); // after mount: the delivery lives on the server and the phone
    const back = () => void flush();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [flush, load]);

  const onCode = React.useCallback((code: string, { beep }: { beep: Beep }) => {
    const name = view?.expected.find((e) => e.code === code)?.name;
    if (name) {
      beep("ok");
      setChecked((s) => new Set(s).add(code));
      setLast({ key: `${code}-${Date.now()}`, tone: "ok", text: `${code} · ${name} · ${t("received")}` });
    } else {
      beep("unknown");
      setExtra((x) => (x.includes(code) ? x : [...x, code]));
      setLast({ key: `${code}-${Date.now()}`, tone: "error", text: `${code} : ${t("unknown")}` });
    }
  }, [t, view]);

  async function addPhoto(kind: PhotoKind, file: File | undefined, forCode?: string) {
    if (!file) return;
    try {
      const { dataUrl } = await shrinkPhoto(file);
      const photo = { localId: crypto.randomUUID(), kind, dataUrl };
      if (forCode) setDamaged((m) => new Map(m).set(forCode, { note: m.get(forCode)?.note ?? "", photo }));
      else setPhotos((p) => [...p, photo]);
      if (kind === "delivery_note") setAi(null);
    } catch {
      toast({ tone: "error", text: t("photoError") });
    }
  }

  async function readNote() {
    const photo = photos.findLast((p) => p.kind === "delivery_note");
    if (!photo || !token) return;
    setAi("reading");
    let id = photo.serverId;
    if (!id) {
      const up = await api<{ id: string }>(`/api/logistics/reception/${token}/photos`, { method: "POST", body: { kind: "delivery_note", contentType: "image/jpeg", data: photo.dataUrl.split(",")[1] } });
      if (!up.ok) return setAi("unavailable");
      id = up.data.id;
      setPhotos((ps) => ps.map((p) => (p.localId === photo.localId ? { ...p, serverId: id } : p)));
    }
    const r = await api<DeliveryNote>(`/api/logistics/reception/${token}/delivery-note`, { method: "POST", body: { photoId: id } });
    setAi(r.ok ? r.data : "unavailable");
  }

  async function confirm() {
    if (!token || !view) return;
    setSending(true);
    try { localStorage.setItem("reception.by", by.trim()); } catch { /* not remembered */ }
    const gps = withGps ? await currentGps() : undefined;
    const damagePhotos = [...damaged.values()].flatMap((d) => d.photo ?? []);
    const p: Pending = {
      batchId: crypto.randomUUID(), photos: [...photos, ...damagePhotos], checked: [...checked], extra,
      damaged: [...damaged].map(([code, d]) => ({ code, note: d.note.trim(), photo: d.photo?.localId })), by: by.trim(), note: note.trim(), ...(gps && { gps }),
      supplies: [...counted].map(([supplyId, n]) => ({ supplyId, counted: n })),
    };
    await idbSet(pendingKey(token), p);
    const out = await sendPending(token, p);
    setSending(false);
    if (out.ok) { setView(out.view); toast({ text: t("done") }); }
    else if (out.later) { setWaiting(true); toast({ text: t("queued") }); }
    else { await idbDel(pendingKey(token)); toast({ tone: "error", text: t("error") }); }
  }

  /** The AI looks at a piece's damage photo (sent first) and proposes; the note stays the person's to change. */
  async function assess(code: string) {
    const d = damaged.get(code);
    if (!d?.photo || !token) return;
    setChecks((m) => new Map(m).set(code, "busy"));
    const failed = () => setChecks((m) => new Map(m).set(code, "error"));
    let id = d.photo.serverId;
    if (!id) {
      const up = await api<{ id: string }>(`/api/logistics/reception/${token}/photos`, { method: "POST", body: { kind: "damage", contentType: "image/jpeg", data: d.photo.dataUrl.split(",")[1] } });
      if (!up.ok) return failed();
      id = up.data.id;
      const photo = { ...d.photo, serverId: id };
      setDamaged((m) => { const c = m.get(code); return c ? new Map(m).set(code, { ...c, photo }) : m; });
    }
    const r = await api<{ condition: AssetCondition; summary: string }>(`/api/logistics/reception/${token}/damage`, { method: "POST", body: { photoId: id } });
    if (!r.ok) return failed();
    setChecks((m) => new Map(m).set(code, r.data));
    setDamaged((m) => { const c = m.get(code); return c && !c.note.trim() ? new Map(m).set(code, { ...c, note: r.data.summary }) : m; });
  }

  if (token && state === "loading") return <p className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("loading")}</p>;
  if (!token || state === "invalid" || !view) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{t("invalid")}</p>;

  const isReturn = view.kind === "return";
  const header = (
    <header className="grid gap-1">
      <h1 className="text-2xl font-bold leading-tight">{t(isReturn ? "returnTitle" : "title", { number: view.number })}</h1>
      <p className="font-medium">{view.site.name}{view.site.address && `, ${view.site.address}`}</p>
      <p className="text-sm text-muted-foreground">{isReturn ? t("returnPeriod", { date: shortDay(view.from) }) : t("period", { from: shortDay(view.from), to: shortDay(view.to) })}</p>
    </header>
  );

  if (view.reception) {
    return (
      <>
        {header}
        <Card className="grid gap-2 p-4">
          <p className="flex items-center gap-2 font-semibold text-success"><CircleCheck className="size-5" aria-hidden="true" />{t(isReturn ? "returnedOn" : "receivedOn", { date: whenFmt.format(new Date(view.reception.at)), by: view.reception.by })}</p>
          {view.reception.missing.length > 0 && <p className="text-sm">{ti("orders.incident.missing")} : <span className="font-mono">{view.reception.missing.join(", ")}</span></p>}
          {view.reception.damaged.length > 0 && <p className="text-sm">{ti("orders.incident.damaged")} : <span className="font-mono">{view.reception.damaged.join(", ")}</span></p>}
          {view.reception.extra.length > 0 && <p className="text-sm">{ti("orders.incident.extra")} : <span className="font-mono">{view.reception.extra.join(", ")}</span></p>}
          {(view.supplies ?? []).map((s) => <p key={s.id} className="text-sm">{t("supplyReceived", { name: s.name, n: num.format(s.received ?? 0), sent: num.format(s.prepared) })}</p>)}
        </Card>
      </>
    );
  }

  const supplies = view.supplies ?? [];
  const missing = view.expected.filter((e) => !checked.has(e.code)).length;
  const supplyGaps = supplies.filter((s) => (counted.get(s.id) ?? 0) !== s.prepared).length;
  const issues = missing + extra.length + damaged.size + supplyGaps;
  const notePhoto = photos.findLast((p) => p.kind === "delivery_note");

  return (
    <>
      {header}
      <p className="text-muted-foreground">{t(isReturn ? "returnLead" : "lead")}</p>
      {waiting && <p role="status" className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm font-medium text-warning">{online ? t("sending") : t("offline")}</p>}

      {view.expected.length > 0 && <QrScanBox onCode={onCode} addLabel={t("add")} feedback={last} />}

      {supplies.length > 0 && (
        <section aria-labelledby="supplies-title" className="grid gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="supplies-title" className="text-lg font-semibold">{t("supplies")}</h2>
            <Button variant="outline" size="sm" onClick={() => setCounted(new Map(supplies.map((s) => [s.id, s.prepared])))}>{t("allSupplies")}</Button>
          </div>
          <p className="text-sm text-muted-foreground">{t("suppliesHint")}</p>
          <ul className="grid gap-2">
            {supplies.map((s) => {
              const n = counted.get(s.id);
              return (
                <li key={s.id} className={cn("grid gap-2 rounded-lg border bg-card p-3", n === s.prepared ? "border-success/40" : "border-border")}>
                  <span className="flex flex-wrap justify-between gap-2"><span className="font-medium">{s.name}</span><span className="text-sm text-muted-foreground">{t("supplySent", { n: num.format(s.prepared) })}</span></span>
                  <NumberStepper id={`rcv-${s.id}`} label={t("supplyCounted", { name: s.name })} min={0} max={100000} value={n ?? 0} onChange={(v) => setCounted((m) => new Map(m).set(s.id, v))} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {view.expected.length > 0 && <section aria-labelledby="expected-title" className="grid gap-2">
        <h2 id="expected-title" className="flex items-baseline justify-between gap-2 text-lg font-semibold">
          {t("expected")}<span className="tabular-nums text-sm font-medium text-muted-foreground" aria-live="polite">{t("count", { count: checked.size, total: view.expected.length })}</span>
        </h2>
        <ul className="grid gap-2">
          {view.expected.map((e) => {
            const on = checked.has(e.code);
            const d = damaged.get(e.code);
            return (
              <li key={e.code} className={cn("grid gap-2 rounded-lg border bg-card p-3", on ? "border-success/40" : "border-border")}>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setChecked((s) => { const n = new Set(s); if (n.has(e.code)) n.delete(e.code); else n.add(e.code); return n; })}
                    aria-pressed={on} aria-label={`${e.code} ${e.name}`} className="grid size-11 shrink-0 place-items-center rounded-pill">
                    {on ? <CircleCheck className="size-6 text-success" aria-hidden="true" /> : <Circle className="size-6 text-muted-foreground" aria-hidden="true" />}
                  </button>
                  <div className="grid min-w-0 flex-1">
                    <span className="truncate font-medium">{e.name}</span>
                    <span className="text-sm text-muted-foreground"><span className="font-mono tracking-wider">{e.code}</span> · {ti(`category.${e.category}`)} · {on ? t("received") : t("waiting")}</span>
                  </div>
                  <Button variant="ghost" size="sm" aria-pressed={Boolean(d)} className={cn(d && "text-danger")}
                    onClick={() => setDamaged((m) => { const n = new Map(m); if (n.has(e.code)) n.delete(e.code); else n.set(e.code, { note: "" }); return n; })}>
                    <CircleAlert aria-hidden="true" /><span className="max-sm:sr-only">{d ? t("damaged") : t("markDamaged", { code: e.code })}</span>
                  </Button>
                </div>
                {d && (
                  <div className="grid gap-2 rounded-md bg-danger-soft p-3">
                    <label className="grid gap-1 text-sm font-medium">{t("damageNote")}
                      <input value={d.note} maxLength={280} onChange={(ev) => setDamaged((m) => new Map(m).set(e.code, { ...d, note: ev.target.value }))} className={inputClass} />
                    </label>
                    <PhotoButton label={t("damagePhoto")} onFile={(f) => void addPhoto("damage", f, e.code)} />
                    {d.photo && <Thumb src={d.photo.dataUrl} alt={t("damagePhoto")} onRemove={() => { setChecks((m) => { const n = new Map(m); n.delete(e.code); return n; }); setDamaged((m) => new Map(m).set(e.code, { note: d.note })); }} removeLabel={t("removePhoto")} />}
                    {d.photo && view.ai && online && (
                      <div className="grid gap-1.5" aria-live="polite">
                        <Button type="button" variant="outline" disabled={checks.get(e.code) === "busy"} onClick={() => void assess(e.code)}>
                          {checks.get(e.code) === "busy" ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
                          {t(checks.get(e.code) === "busy" ? "assessing" : "assess")}
                        </Button>
                        {checks.get(e.code) === "error" && <p role="alert" className="text-sm text-danger">{t("aiUnavailable")}</p>}
                        {typeof checks.get(e.code) === "object" && (() => {
                          const c = checks.get(e.code) as { condition: AssetCondition; summary: string };
                          return <p className="text-sm"><strong>{t("assessResult", { condition: ti(`condition.${c.condition}`) })}</strong> {c.summary} {t("assessHint")}</p>;
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {extra.length > 0 && (
          <div className="grid gap-1.5">
            <h3 className="font-medium">{t("extra")}</h3>
            <ul className="flex flex-wrap gap-2">
              {extra.map((c) => (
                <li key={c} className="flex items-center gap-1 rounded-pill bg-warning-soft ps-3 text-sm text-warning">
                  <span className="font-mono">{c}</span>
                  <Button variant="ghost" size="icon" aria-label={t("removeExtra", { code: c })} onClick={() => setExtra((x) => x.filter((y) => y !== c))}><X /></Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>}

      {!isReturn && <section aria-labelledby="photos-title" className="grid gap-3">
        <h2 id="photos-title" className="text-lg font-semibold">{t("photos")}</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <PhotoButton label={t("standPhoto")} onFile={(f) => void addPhoto("stand", f)} />
          <PhotoButton label={t("notePhoto")} icon={<FileText aria-hidden="true" />} onFile={(f) => void addPhoto("delivery_note", f)} />
        </div>
        {photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {photos.map((p) => <li key={p.localId}><Thumb src={p.dataUrl} alt={p.kind === "stand" ? t("standPhoto") : t("notePhoto")} onRemove={() => setPhotos((ps) => ps.filter((x) => x.localId !== p.localId))} removeLabel={t("removePhoto")} /></li>)}
          </ul>
        )}
        {notePhoto && view.ai && (
          <Card className="grid gap-3 p-4">
            <Button variant="outline" disabled={!online || ai === "reading"} onClick={() => void readNote()} aria-describedby="ai-hint">
              {ai === "reading" ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
              {ai === "reading" ? t("aiReading") : t("readAi")}
            </Button>
            <p id="ai-hint" className="text-sm text-muted-foreground">{online ? t("aiHint") : t("aiOffline")}</p>
            {ai === "unavailable" && <p role="alert" className="text-sm text-danger">{t("aiUnavailable")}</p>}
            {ai && typeof ai === "object" && (
              <div className="grid gap-1.5" aria-live="polite">
                <p className="font-medium">{t("aiResult")}{ai.number && ` ${ai.number}`}</p>
                {ai.number && ai.number !== view.number && <p className="text-sm font-medium text-warning">{t("aiOtherNumber", { number: view.number })}</p>}
                <ul className="grid gap-1">
                  {ai.lines.map((l, i) => (
                    <li key={i} className={cn("flex flex-wrap justify-between gap-2 rounded-md px-3 py-1.5 text-sm", !l.category ? "bg-muted" : l.quantity === l.expected ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
                      <span>{t("aiLine", { designation: l.designation, quantity: l.quantity })}</span>
                      <span>{l.category ? t("aiExpected", { expected: l.expected }) : t("aiOther")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        )}
      </section>}

      <section className="grid gap-3">
        <label className="grid gap-1.5 text-sm font-medium">{t("by")}<input value={by} onChange={(e) => setBy(e.target.value)} maxLength={80} placeholder={t("byHint")} autoComplete="name" className={inputClass} /></label>
        <label className="grid gap-1.5 text-sm font-medium">{t("note")}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} className={inputClass} /></label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />{t("gps")}
        </label>
        {missing > 0 && <p className="text-sm text-warning">{t("missing", { count: missing })}</p>}
        {supplyGaps > 0 && <p className="text-sm text-warning">{t("supplyGaps", { count: supplyGaps })}</p>}
        <Button size="lg" disabled={sending || waiting} onClick={() => void confirm()} variant={issues ? "outline" : "default"}>
          {sending && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {issues ? t("confirmIssues", { count: issues }) : t("confirm")}
        </Button>
      </section>
    </>
  );
}

/** Take a photo with the phone's camera (or pick one). */
function PhotoButton({ label, onFile, icon }: { label: string; onFile: (file: File | undefined) => void; icon?: React.ReactNode }) {
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => input.current?.click()}>{icon ?? <Camera aria-hidden="true" />}{label}</Button>
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}

function Thumb({ src, alt, onRemove, removeLabel }: { src: string; alt: string; onRemove: () => void; removeLabel: string }) {
  return (
    <div className="relative overflow-hidden rounded-md border border-border">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="aspect-[4/3] w-full object-cover" />
      <Button variant="outline" size="icon" aria-label={removeLabel} onClick={onRemove} className="absolute end-1 top-1 bg-card"><Trash2 /></Button>
    </div>
  );
}
