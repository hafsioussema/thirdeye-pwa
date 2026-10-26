"use client";

import { CloudOff, RefreshCw, Trash2, Wifi } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import type { AssistedResult, CaptureDefinition } from "@/lib/engagement/assisted";
import { addEntry, applyResults, type CaptureState, counts, discardEntry, emptyState, toUpload } from "@/lib/engagement/capture-store";
import { LIMITS, type VariantKey } from "@/lib/engagement/constants";
import { imageUrl, type RawAnswers } from "@/lib/engagement/survey-schema";
import { clearCaptureSession, clearEngagementCaptureData, loadCapture, loadCaptureAny, saveCapture } from "./capture-storage";
import { SurveyForm } from "./survey-form";
import { ErrorText, Section, useApiError } from "./ui";

/** Keeps every question picture of the survey as a data URL, so the form still shows them with no network. Fails soft. */
async function saveImages(def: CaptureDefinition, have: Record<string, string>): Promise<Record<string, string>> {
  const out = { ...have };
  const keys = new Set(def.variants.flatMap((v) => v.survey.questions.flatMap((q) => (q.image ? [q.image.key] : []))));
  for (const key of keys) {
    if (out[key]) continue;
    try {
      const blob = await (await fetch(imageUrl(key))).blob();
      out[key] = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch {
      /* without it the picture is just missing offline */
    }
  }
  for (const key of Object.keys(out)) if (!keys.has(key)) delete out[key];
  return out;
}

const randomVariant =(variants: CaptureDefinition["variants"]) => variants[variants.length > 1 ? crypto.getRandomValues(new Uint8Array(1))[0] % variants.length : 0];

/**
 * A promoter types a customer's answers on their own device. Entries are kept in IndexedDB (scoped to the signed-in
 * account), shown as "pending", and uploaded when the connection allows, each with a key that makes a retry harmless and with
 * the survey version that was on screen. Nothing here issues, promises or redeems a coupon: that stays an online, customer-held
 * flow. The page itself must have been opened online once; after that, typing and keeping entries works with no network.
 */
export function CaptureApp({ sessionId, accountId }: { sessionId: string; accountId: string | null }) {
  const t = useTranslations("Engagement.capture");
  const f = useFormatter();
  const apiError = useApiError();
  // `accountId` is null on the offline page (no server to ask who is signed in): it opens what this device kept.
  const [state, setState] = React.useState<CaptureState>(() => emptyState(accountId ?? "", sessionId));
  const [ready, setReady] = React.useState(false);
  const [online, setOnline] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [variant, setVariant] = React.useState<CaptureDefinition["variants"][number] | null>(null);
  const stateRef = React.useRef(state);
  const syncingRef = React.useRef(false);

  const commit = React.useCallback(async (next: CaptureState) => {
    stateRef.current = next;
    setState(next);
    await saveCapture(next);
  }, []);

  const sync = React.useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setSyncing(true); setError(null);
    let saved = 0;
    try {
      for (let guard = 0; guard < 20; guard++) {
        const batch = toUpload(stateRef.current, LIMITS.assistedBatch);
        if (batch.length === 0) break;
        const r = await api<{ results: AssistedResult[] }>(`/api/engagement/sessions/${sessionId}/assisted`, {
          method: "POST",
          body: { entries: batch.map(({ entryId, surveyId, variantKey, capturedAt, answers }) => ({ entryId, surveyId, variantKey, capturedAt, answers })) },
        });
        if (!r.ok) { setError(apiError(r)); break; } // everything stays pending: the same entries are sent again later
        saved += r.data.results.filter((x) => x.status === "saved").length;
        await commit(applyResults(stateRef.current, r.data.results));
        // a batch the server refused entirely would loop forever: rejected entries are no longer "pending", so it ends
      }
      if (saved > 0) setNotice(t("synced", { n: saved }));
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [sessionId, apiError, commit, t]);

  // Load what the device holds, refresh the survey definition when online, then send what is waiting.
  React.useEffect(() => {
    let live = true;
    (async () => {
      let s = accountId ? await loadCapture(accountId, sessionId) : ((await loadCaptureAny(sessionId)) ?? emptyState("", sessionId));
      if (navigator.onLine) {
        const r = await api<CaptureDefinition>(`/api/engagement/sessions/${sessionId}/capture`);
        if (r.ok) s = { ...s, definition: r.data, images: await saveImages(r.data, s.images ?? {}) };
        else if (!s.definition) setError(apiError(r));
      }
      if (!live) return;
      stateRef.current = s;
      setState(s);
      setVariant(s.definition ? randomVariant(s.definition.variants) : null);
      setOnline(navigator.onLine);
      setReady(true);
      await saveCapture(s);
      void sync();
    })();
    return () => { live = false; };
  }, [accountId, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const up = () => { setOnline(true); void sync(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, [sync]);

  // Logging out from the app menu while this page is open wipes what this device kept (private data goes with the session).
  React.useEffect(() => {
    const original = window.fetch;
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await original(...args);
      const url = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].pathname : (args[0] as Request).url;
      if (res.ok && /\/api\/auth\/logout(-all)?$/.test(url)) void clearEngagementCaptureData();
      return res;
    };
    return () => { window.fetch = original; };
  }, []);

  async function save(answers: RawAnswers) {
    if (!variant) return;
    const entry = { entryId: crypto.randomUUID(), surveyId: variant.surveyId, variantKey: variant.key as VariantKey | null, capturedAt: new Date().toISOString(), answers };
    await commit(addEntry(stateRef.current, entry));
    setNotice(navigator.onLine ? t("savedOnline") : t("savedOffline"));
    setFormKey((k) => k + 1);
    setVariant(randomVariant(stateRef.current.definition!.variants));
    void sync();
  }

  async function wipe() {
    if (!window.confirm(t("confirmWipe"))) return;
    await clearCaptureSession(sessionId);
    const fresh = { ...emptyState(stateRef.current.accountId, sessionId), definition: stateRef.current.definition, images: stateRef.current.images };
    stateRef.current = fresh;
    setState(fresh);
  }

  const c = counts(state);
  const def = state.definition;
  const outside = def ? Date.now() < new Date(def.session.startsAt).getTime() - 10 * 60_000 || Date.now() > new Date(def.session.endsAt).getTime() + 10 * 60_000 : false;
  const when = (iso: string) => f.dateTime(new Date(iso), { dateStyle: "short", timeStyle: "short" });

  return (
    <div className="mx-auto grid w-full max-w-xl gap-5">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <span className={online ? "inline-flex items-center gap-2 rounded-pill border border-success/30 bg-success-soft px-3 py-1.5 text-sm font-medium text-success" : "inline-flex items-center gap-2 rounded-pill border border-warning/30 bg-warning-soft px-3 py-1.5 text-sm font-medium text-warning"}>
          {online ? <Wifi className="size-4" aria-hidden="true" /> : <CloudOff className="size-4" aria-hidden="true" />}{online ? t("online") : t("offline")}
        </span>
        <span className="tabular text-sm" role="status">{t("pending", { n: c.pending })}{c.rejected > 0 && ` · ${t("rejectedCount", { n: c.rejected })}`}</span>
        <Button variant="outline" size="sm" onClick={() => void sync()} disabled={syncing || !online || c.pending === 0} aria-busy={syncing}><RefreshCw />{syncing ? t("syncing") : t("syncNow")}</Button>
      </div>

      <p role="note" className="rounded-md bg-muted p-3 text-sm">{t("noCoupon")}</p>
      {!online && <p role="status" className="rounded-md bg-warning-soft p-3 text-sm text-warning">{t("offlineNote")}</p>}
      {outside && <p role="alert" className="rounded-md bg-warning-soft p-3 text-sm font-medium text-warning">{t("outsideDates")}</p>}
      <ErrorText>{error}</ErrorText>
      {notice && <p role="status" className="text-sm font-medium text-success">{notice}</p>}

      {!ready ? <p role="status" className="text-muted-foreground">{t("loading")}</p> : !def || !variant ? <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("noDefinition")}</p> : (
        <Card className="p-4 sm:p-6"><SurveyForm key={formKey} survey={variant.survey} onSubmit={(a) => void save(a)} resolveImage={(k) => state.images?.[k]} /></Card>
      )}

      {state.entries.length > 0 && (
        <Section title={t("queue.title")} lead={t("queue.lead")}>
          <ul className="grid gap-2">
            {state.entries.map((e) => (
              <li key={e.entryId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card p-3 text-sm">
                <span className="grid">
                  <span className="tabular">{when(e.capturedAt)}{e.variantKey ? ` · ${e.variantKey}` : ""}</span>
                  <span className={e.status === "rejected" ? "font-medium text-danger" : "text-muted-foreground"}>{e.status === "rejected" ? t(`reason.${e.reason ?? "ANSWERS_INVALID"}`) : t("queue.waiting")}</span>
                </span>
                <Button variant="ghost" onClick={() => void commit(discardEntry(stateRef.current, e.entryId))} aria-label={t("queue.discard", { when: when(e.capturedAt) })}><Trash2 />{t("queue.discardShort")}</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-1">
        <Button variant="ghost" className="justify-self-start" onClick={() => void wipe()}><Trash2 />{t("wipe")}</Button>
        <p className="text-xs text-muted-foreground">{t("privacy")}</p>
      </div>
    </div>
  );
}
