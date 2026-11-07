"use client";

import { CircleCheck, MapPin, Search, Store, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { Place } from "@/lib/stores/schemas";
import { type KnownStore, samePlace } from "@/lib/teams/map";
import { cn } from "@/lib/utils";
import type { Pin } from "./pin-map";

// The pin map (MapLibre) is only downloaded when a place is picked.
const PinMap = dynamic(() => import("./pin-map").then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" />,
});

/**
 * "Add a store": search a real store by name (OpenStreetMap), pick it, check its building on the map (tap another
 * building to change it), and it joins the shared catalog: every PM sees it on their Team map and can walk in it.
 * A place already on the map under any name (samePlace) is not added twice: the dialog names it and shows it instead.
 * A full-screen sheet on phones, a centred dialog from 640px (native <dialog>: focus trap and Esc for free).
 */
export function AddStoreDialog({ near, known, onAdded }: { near: { lat: number; lng: number } | null; known: KnownStore[]; onAdded: (key: string) => void }) {
  const t = useTranslations("App.teams.map.addStore");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [q, setQ] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [places, setPlaces] = React.useState<Place[] | null>(null);
  const [picked, setPicked] = React.useState<Place | null>(null);
  const [name, setName] = React.useState("");
  const [pin, setPin] = React.useState<Pin | null>(null);
  const [pinBroken, setPinBroken] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const onMap = (place: { location: { lat: number; lng: number }; footprint?: [number, number][] | null }) => known.find((k) => samePlace(k, place)) ?? null;
  // Follows the building picked on the map, not only the search result.
  const already = pin ? onMap({ location: { lat: pin.lat, lng: pin.lng }, footprint: pin.footprint }) : null;

  function show(key: string) {
    startTransition(() => {
      dialog.current?.close();
      router.refresh();
      onAdded(key);
    });
  }

  function reset() {
    setQ("");
    setPlaces(null);
    setPicked(null);
    setName("");
    setPin(null);
    setError(null);
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setSearching(true);
    setError(null);
    const params = new URLSearchParams({ q: q.trim(), ...(near && { lat: String(near.lat.toFixed(4)), lng: String(near.lng.toFixed(4)) }) });
    const r = await api<Place[]>(`/api/stores/search?${params}`);
    setSearching(false);
    if (!r.ok) {
      setPlaces(null);
      setError(r.network ? t("errors.network") : r.status === 429 ? t("errors.tooMany") : t("errors.search"));
      return;
    }
    setPlaces(r.data);
    setPicked(null);
  }

  function pick(p: Place) {
    setPicked(p);
    setName(p.name);
    setPin({ lat: p.location.lat, lng: p.location.lng, ...(p.footprint && { footprint: p.footprint }) });
    setError(null);
  }

  async function add() {
    if (already) return show(already.key);
    if (!picked || !pin || !name.trim()) return;
    setSaving(true);
    setError(null);
    const body = {
      name: name.trim(),
      location: { lat: pin.lat, lng: pin.lng },
      ...(pin.footprint && { footprint: pin.footprint }),
      ...(picked.address && { address: picked.address }),
      osm: picked.osm,
    };
    const r = await api<{ key?: string; details?: { store?: { key: string } } }>("/api/stores", { method: "POST", body });
    setSaving(false);
    // Added, or already in the catalog under any name (another PM was quicker): either way, show that store.
    const key = r.ok ? r.data.key : r.status === 409 ? r.data?.details?.store?.key : undefined;
    if (key) return show(key);
    setError(r.network ? t("errors.network") : r.status === 400 ? t("errors.invalid") : t("errors.generic"));
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { reset(); dialog.current?.showModal(); }}>
        <Store />{t("button")}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="add-store-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-xl sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
          <div className="grid gap-1">
            <h2 id="add-store-title" className="text-xl font-bold">{t("title")}</h2>
            <p className="text-sm text-muted-foreground">{t("lead")}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("close")}><X /></Button>
        </header>

        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-5 sm:px-6">
          <form onSubmit={search} className="grid gap-1.5" role="search">
            <div className="flex items-end gap-2">
              <Field id="store-search" className="min-w-0 flex-1" type="search" label={t("search")} value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
              <Button type="submit" disabled={searching || q.trim().length < 2} aria-busy={searching}>
                <Search />{searching ? t("searching") : t("searchButton")}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">{t("searchHint")}</p>
          </form>
          {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}

          {places && (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{places.length ? t("results", { count: places.length }) : t("none")}</legend>
              {places.map((p) => {
                const active = picked?.osm.id === p.osm.id && picked.osm.type === p.osm.type;
                const there = onMap(p);
                return (
                  <label
                    key={`${p.osm.type}${p.osm.id}`}
                    className={cn(
                      "flex min-h-14 cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                      active ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted",
                    )}
                  >
                    <input type="radio" name="store-place" checked={active} onChange={() => pick(p)} className="sr-only" />
                    <Store className={cn("mt-0.5 size-5 shrink-0", p.shop ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                    <span className="grid min-w-0 flex-1">
                      <span className="font-semibold">{p.name}</span>
                      {p.address && <span className="truncate text-sm text-muted-foreground">{p.address}</span>}
                      <span className="text-xs text-muted-foreground">{p.shop ? t("kind", { kind: p.kind.replaceAll("_", " ") }) : t("notShop", { kind: p.kind.replaceAll("_", " ") })}</span>
                      {there && (
                        <span className="mt-1 flex items-center gap-1.5 text-sm font-medium text-primary">
                          <MapPin className="size-4 shrink-0" aria-hidden="true" />{t("alreadyAs", { name: there.name })}
                        </span>
                      )}
                    </span>
                    {active && <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />}
                  </label>
                );
              })}
              <p className="text-xs text-muted-foreground">{t("attribution")}</p>
            </fieldset>
          )}

          {picked && (
            <div className="grid gap-3 border-t border-border pt-4">
              <Field id="store-name" label={t("name")} hint={t("nameHint")} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
              <p aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
                <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                {pin?.footprint ? t("building") : t("pinOnly")}
              </p>
              {already && (
                <p role="status" className="flex items-start gap-2 rounded-md border border-input bg-muted px-3 py-2 text-sm">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span><span className="font-semibold">{t("alreadyAs", { name: already.name })}</span> {t("alreadyHint")}</span>
                </p>
              )}
              {!pinBroken && (
                <div className="relative h-60 overflow-hidden rounded-md border border-input bg-muted">
                  <PinMap value={pin} onChange={setPin} focus={picked.location} label={t("map")} onUnavailable={() => setPinBroken(true)} />
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          <Button className="w-full" disabled={!picked || (!already && !name.trim()) || saving} aria-busy={saving} onClick={add}>
            {already ? <><MapPin />{t("showExisting", { name: already.name })}</> : <><Store />{saving ? t("adding") : t("add")}</>}
          </Button>
        </footer>
      </dialog>
    </>
  );
}
