"use client";

import { CircleCheck, CloudOff, Minus, Plus, RotateCcw, Send, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { idbDel, idbGet, idbSet } from "@/lib/client/idb";
import { countBody, type CountView } from "@/lib/logistics/supply-schemas";
import { plain } from "../inputs";
import { useLinkToken } from "../public-shell";
import { QrScanBox, type Beep, type ScanFeedback } from "../qr-camera";
import { FieldError, useChecks } from "../validation";

/** A count waiting on the phone (made offline): sent once, when the network is back. */
type Pending = { batchId: string; at: string; by: string; counts: { supplyId: string; counted: number }[] };

const whenFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";
const viewKey = (token: string) => `count.view.${token}`;
const draftKey = (token: string) => `count.draft.${token}`;
const pendingKey = (token: string) => `count.pending.${token}`;
const MAX = 1_000_000;

function readLocal<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}
function writeLocal(key: string, value: unknown) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* not kept */ }
}

async function send(token: string, p: Pending): Promise<{ ok: true; view: CountView } | { ok: false; later: boolean }> {
  const r = await api<CountView>(`/api/logistics/count/${token}`, { method: "POST", body: { batchId: p.batchId, at: p.at, counts: p.counts, ...(p.by && { by: p.by }) } });
  if (!r.ok) return { ok: false, later: retryLater(r) };
  await idbDel(pendingKey(token));
  return { ok: true, view: r.data };
}

/**
 * Lot 5: counting a site's products, from the QR stuck on the stand (no account). Each barcode scanned adds one to its
 * product; a number can be typed too. The count is blind (nothing preset): what is really there. Products not counted
 * are left as they are. Works offline: the count (and a count in progress) stays on the phone and is sent once.
 */
export function CountApp() {
  const t = useTranslations("App.logistics.count");
  const toast = useToast();
  const token = useLinkToken();
  const [view, setView] = React.useState<CountView | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "invalid" | "sent">("loading");
  const [counts, setCounts] = React.useState<Map<string, number>>(new Map());
  const [by, setBy] = React.useState(() => readLocal<string>("count.by") ?? "");
  const [query, setQuery] = React.useState("");
  const [last, setLast] = React.useState<ScanFeedback | null>(null);
  const [sending, setSending] = React.useState(false);
  const [waiting, setWaiting] = React.useState(false);
  const v = useChecks();
  const sendBox = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async () => {
    if (!token) return setState("invalid");
    const draft = readLocal<[string, number][]>(draftKey(token));
    if (draft) setCounts(new Map(draft));
    const r = await api<CountView>(`/api/logistics/count/${token}`);
    if (r.ok) {
      setView(r.data);
      setState("ready");
      writeLocal(viewKey(token), r.data);
    } else if (r.network) {
      const cached = readLocal<CountView>(viewKey(token));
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
    const out = await send(token, p);
    if (out.ok) { setWaiting(false); setView(out.view); toast({ text: t("done") }); }
    else if (!out.later) { setWaiting(false); await idbDel(pendingKey(token)); toast({ tone: "error", text: t("error") }); }
  }, [t, toast, token]);

  React.useEffect(() => {
    queueMicrotask(() => void load().then(flush)); // after mount: the site lives on the server and the phone
    const back = () => void flush();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [flush, load]);

  // A count in progress survives a reload or a closed tab.
  React.useEffect(() => { if (token && state === "ready") writeLocal(draftKey(token), counts.size ? [...counts] : null); }, [counts, state, token]);

  const set = (id: string, n: number | null) => setCounts((m) => {
    const next = new Map(m);
    if (n === null) next.delete(id); else next.set(id, Math.max(0, Math.min(MAX, Math.round(n) || 0)));
    return next;
  });

  const onCode = React.useCallback((ean: string, { beep }: { beep: Beep }) => {
    const s = view?.supplies.find((x) => x.ean === ean);
    if (!s) {
      beep("unknown");
      return setLast({ key: `${ean}-${Date.now()}`, tone: "error", text: t("unknownEan", { ean }) });
    }
    beep("ok");
    const n = Math.min(MAX, (counts.get(s.id) ?? 0) + 1);
    setCounts((m) => new Map(m).set(s.id, n));
    setLast({ key: `${ean}-${Date.now()}`, tone: "ok", text: t("added", { name: s.name, n }) });
  }, [counts, t, view]);

  async function submit() {
    if (!token) return;
    const p: Pending = { batchId: crypto.randomUUID(), at: new Date().toISOString(), by: by.trim(), counts: [...counts].map(([supplyId, counted]) => ({ supplyId, counted })) };
    if (!v.check(countBody, { ...p, ...(!p.by && { by: undefined }) }, sendBox.current)) return;
    writeLocal("count.by", by.trim());
    await idbSet(pendingKey(token), p);
    setSending(true);
    const out = navigator.onLine ? await send(token, p) : { ok: false as const, later: true };
    setSending(false);
    if (out.ok) setView(out.view);
    else if (!out.later) { await idbDel(pendingKey(token)); return toast({ tone: "error", text: t("error") }); }
    setWaiting(!out.ok);
    setCounts(new Map());
    setState("sent");
  }

  if (state === "loading") return <p className="text-muted-foreground" role="status">{t("loading")}</p>;
  if (state === "invalid" || !view) {
    return (
      <div className="grid gap-2 rounded-lg border border-dashed border-input bg-card p-6">
        <h1 className="text-xl font-semibold">{t("invalidTitle")}</h1>
        <p className="text-muted-foreground">{t("invalid")}</p>
      </div>
    );
  }

  const q = plain(query.trim());
  const shown = view.supplies.filter((s) => !q || plain(`${s.name} ${s.ean ?? ""}`).includes(q));
  const counted = view.supplies.filter((s) => counts.has(s.id));

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <p className="text-sm font-medium text-muted-foreground">{t("title")}</p>
        <h1 className="text-[clamp(1.5rem,5vw,2rem)] font-bold leading-tight">{view.site.name}</h1>
        {(view.site.address || view.site.city) && <p className="text-muted-foreground">{[view.site.address, view.site.city].filter(Boolean).join(", ")}</p>}
        {view.lastCount && <p className="text-sm text-muted-foreground">{t("lastCount", { date: whenFmt.format(new Date(view.lastCount.at)), by: view.lastCount.by || t("someone") })}</p>}
      </div>

      {waiting && <p role="status" className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm font-medium text-warning"><CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("waiting")}</p>}

      {state === "sent" ? (
        <Card className="grid gap-3 p-5">
          <p className="flex items-center gap-2 text-lg font-semibold"><CircleCheck className="size-5 text-success" aria-hidden="true" />{waiting ? t("kept") : t("done")}</p>
          <Button variant="outline" className="justify-self-start" onClick={() => { setLast(null); setState("ready"); }}><RotateCcw aria-hidden="true" />{t("again")}</Button>
        </Card>
      ) : view.supplies.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("noProducts")}</p>
      ) : (
        <>
          <p className="max-w-[60ch]">{t("lead")}</p>
          <QrScanBox kind="ean" onCode={onCode} addLabel={t("add")} feedback={last} />

          <section aria-labelledby="count-products" className="grid gap-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="count-products" className="text-lg font-semibold">{t("products", { counted: counted.length, total: view.supplies.length })}</h2>
              {view.supplies.length > 8 && (
                <label className="grid gap-1.5 text-sm font-medium sm:w-64">{t("search")}
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={80} className={inputClass} />
                </label>
              )}
            </div>
            <ul className="grid gap-2">
              {shown.map((s) => {
                const n = counts.get(s.id);
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                    <div className="grid min-w-0 gap-0.5">
                      <span className="font-medium">{s.name}</span>
                      <span className="text-sm text-muted-foreground">{t(`kind.${s.kind}`)}{s.ean && <> · <span className="font-mono tracking-wider">{s.ean}</span></>}</span>
                    </div>
                    {n === undefined ? (
                      <Button variant="outline" onClick={() => set(s.id, 0)} aria-label={t("countIt", { name: s.name })}>{t("count")}</Button>
                    ) : (
                      <div className="flex items-center gap-1" role="group" aria-label={s.name}>
                        <Button variant="outline" size="icon" aria-label={t("less", { name: s.name })} disabled={n <= 0} onClick={() => set(s.id, n - 1)}><Minus /></Button>
                        <input type="number" inputMode="numeric" min={0} max={MAX} value={n} aria-label={t("countOf", { name: s.name })}
                          onChange={(e) => set(s.id, e.target.valueAsNumber)} className="h-11 w-24 rounded-md border border-input bg-card px-2 text-center text-base tabular-nums" />
                        <Button variant="outline" size="icon" aria-label={t("more", { name: s.name })} onClick={() => set(s.id, n + 1)}><Plus /></Button>
                        <Button variant="ghost" size="icon" aria-label={t("uncount", { name: s.name })} onClick={() => set(s.id, null)}><X /></Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <Card ref={sendBox} className="grid gap-3 p-4">
            <label className="grid gap-1.5 text-sm font-medium">{t("by")}
              <input value={by} onChange={(e) => setBy(e.target.value)} maxLength={80} autoComplete="name" aria-invalid={v.has("by") || undefined} aria-describedby="count-by-error" className={inputClass} />
              <FieldError id="count-by-error" message={v.error("by")} />
            </label>
            <FieldError id="count-counts-error" message={v.error("counts", t("nothingCounted"))} />
            <p className="text-sm text-muted-foreground">{t("blind")}</p>
            <Button disabled={sending} onClick={() => void submit()}><Send aria-hidden="true" />{t("submit", { count: counts.size })}</Button>
          </Card>
        </>
      )}
    </div>
  );
}
