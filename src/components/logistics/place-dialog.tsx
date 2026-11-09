"use client";

import { Crosshair, LoaderCircle, MapPin, Pencil, Plus, Search, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { createPlaceBody, PLACE_KINDS, updatePlaceBody, type FoundAddress, type Place, type PlaceKind } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { currentGps } from "./passport-actions";
import { useOnlineOnly } from "./use-offline";
import { useChecks } from "./validation";
import type { LatLng } from "./map/place-picker-map";

const PlacePickerMap = dynamic(() => import("./map/place-picker-map"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" />,
});

type Status = { tone: "info" | "error"; text: string } | null;

/**
 * Add or edit a depot / site. The address can be typed, searched (OpenStreetMap, on submit only) or taken from the map:
 * tap to drop the pin, drag it, or use the phone's position; a new pin fills in the address, which stays editable.
 * Full screen on phones, a centred dialog from 640px (native <dialog>: focus trap and Esc for free).
 */
export function PlaceDialog({ place, onSaved, trigger = "button" }: {
  /** Editing this place; absent = a new one. */
  place?: Place;
  onSaved?: (place: Place, created: boolean) => void;
  /** How the opening control looks. */
  trigger?: "button" | "icon";
}) {
  const t = useTranslations("App.logistics.placeForm");
  const tl = useTranslations("App.logistics");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const editing = Boolean(place);
  const id = React.useId(); // one dialog per place card: ids must not repeat
  const [isOpen, setIsOpen] = React.useState(false); // the form (and its map) only exists while open

  const [kind, setKind] = React.useState<PlaceKind>(place?.kind ?? "depot");
  const [name, setName] = React.useState(place?.name ?? "");
  const [address, setAddress] = React.useState(place?.address ?? "");
  const [city, setCity] = React.useState(place?.city ?? "");
  const [pin, setPin] = React.useState<LatLng | null>(place?.location ?? null);
  const [focus, setFocus] = React.useState<LatLng | null>(null);
  const [typed, setTyped] = React.useState(false); // the person edited the address by hand: suggest, don't overwrite
  const [suggestion, setSuggestion] = React.useState<FoundAddress | null>(null);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<FoundAddress[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [noMap, setNoMap] = React.useState(false);
  const [status, setStatus] = React.useState<Status>(null);
  const v = useChecks();
  const [pending, setPending] = React.useState(false);

  const ifOnline = useOnlineOnly();
  function open() {
    setKind(place?.kind ?? "depot");
    setName(place?.name ?? "");
    setAddress(place?.address ?? "");
    setCity(place?.city ?? "");
    setPin(place?.location ?? null);
    setFocus(null);
    setTyped(false);
    setSuggestion(null);
    setResults(null);
    setStatus(null);
    v.clear();
    setIsOpen(true);
    dialog.current?.showModal();
  }

  const failText = (status: number, network?: boolean) => (network ? t("offline") : status === 429 ? t("tooMany") : t("searchDown"));

  /** A new pin from the map or the phone: look up the address under it. */
  async function pinMoved(p: LatLng) {
    setPin(p);
    setStatus({ tone: "info", text: t("lookingUp") });
    const r = await api<FoundAddress | null>(`/api/logistics/geocode/reverse?lat=${p.lat}&lng=${p.lng}`);
    if (!r.ok) return setStatus({ tone: "error", text: failText(r.status, r.network) });
    if (!r.data) return setStatus({ tone: "info", text: t("noAddress") });
    if (typed) {
      setSuggestion(r.data);
      setStatus(null);
    } else {
      setAddress(r.data.address);
      setCity(r.data.city);
      setStatus({ tone: "info", text: t("filled") });
    }
  }

  async function search() {
    const q = query.trim();
    if (q.length < 3) return setStatus({ tone: "error", text: t("tooShort") });
    setSearching(true);
    setStatus(null);
    const near = pin ? `&lat=${pin.lat}&lng=${pin.lng}` : "";
    const r = await api<FoundAddress[]>(`/api/logistics/geocode?q=${encodeURIComponent(q)}${near}`);
    setSearching(false);
    if (!r.ok) return setStatus({ tone: "error", text: failText(r.status, r.network) });
    setResults(r.data);
    if (r.data.length === 0) setStatus({ tone: "info", text: t("noResults") });
  }

  function choose(a: FoundAddress) {
    setPin(a.location);
    setFocus(a.location);
    setAddress(a.address);
    setCity(a.city);
    setTyped(false);
    setSuggestion(null);
    setResults(null);
    if (!name.trim()) setName(a.label.split(",")[0].slice(0, 80));
    setStatus({ tone: "info", text: t("filled") });
  }

  async function usePosition() {
    setStatus({ tone: "info", text: t("locating") });
    const gps = await currentGps();
    if (!gps) return setStatus({ tone: "error", text: t("noPosition") });
    const p = { lat: Math.round(gps.lat * 1e6) / 1e6, lng: Math.round(gps.lng * 1e6) / 1e6 };
    setFocus(p);
    pinMoved(p);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = { name, address: address.trim() || undefined, city: city.trim() || undefined, location: pin };
    const body = editing ? { ...fields, address: address.trim(), city: city.trim() } : { kind, ...fields };
    if (!v.check(editing ? updatePlaceBody : createPlaceBody, body, e.currentTarget)) return setStatus({ tone: "error", text: t("fixFields") });
    setPending(true);
    const r = editing
      ? await api<Place>(`/api/logistics/places/${place!.id}`, { method: "PATCH", body })
      : await api<Place>("/api/logistics/places", { method: "POST", body });
    setPending(false);
    if (!r.ok) {
      v.fromServer(r.data);
      return setStatus({ tone: "error", text: r.status === 400 ? t("fixFields") : t("saveError") });
    }
    dialog.current?.close();
    onSaved?.(r.data, !editing);
    router.refresh();
  }

  return (
    <>
      {trigger === "icon" ? (
        <Button variant="ghost" size="icon" aria-label={t("editNamed", { name: place?.name ?? "" })} onClick={() => ifOnline(open)}><Pencil /></Button>
      ) : (
        <Button variant={editing ? "outline" : "default"} onClick={() => ifOnline(open)}>{editing ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}{editing ? t("edit") : t("add")}</Button>
      )}
      <dialog
        ref={dialog}
        onClose={() => setIsOpen(false)}
        aria-labelledby={`${id}-title`}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-h-[92dvh] sm:max-w-2xl sm:rounded-lg sm:border sm:border-border"
      >
        {isOpen && <form onSubmit={submit} className="grid gap-4 p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]" noValidate>
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${id}-title`} className="text-xl font-semibold">{editing ? t("edit") : t("add")}</h2>
            <Button type="button" variant="ghost" size="icon" aria-label={t("close")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>

          {!editing && (
            <fieldset className="grid min-w-0 gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">{t("kind")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {PLACE_KINDS.map((k) => (
                  <label key={k} className="grid min-h-11 cursor-pointer gap-0.5 rounded-md border border-input bg-card px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-muted">
                    <span className="flex items-center gap-2 font-medium">
                      <input type="radio" name={`${id}-kind`} value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-[var(--color-primary)]" />
                      {tl(`kind.${k}`)}
                    </span>
                    <span className="text-xs text-muted-foreground">{t(`kindHint.${k}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <Field id={`${id}-name`} label={t("name")} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-required="true"
            error={v.error("name", t("nameError"))} placeholder={t(`namePlaceholder.${kind}`)} />

          <div className="grid gap-2">
            <label htmlFor={`${id}-search`} className="text-sm font-medium">{t("search")}</label>
            <div className="flex gap-2">
              <input
                id={`${id}-search`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
                placeholder={t("searchPlaceholder")}
                maxLength={120}
                className="h-11 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-base"
              />
              <Button type="button" variant="outline" onClick={search} disabled={searching} aria-label={t("searchButton")}>
                {searching ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Search aria-hidden="true" />}
                <span className="max-sm:sr-only">{t("searchButton")}</span>
              </Button>
            </div>
            {results && results.length > 0 && (
              <div className="grid gap-1">
                <ul className="grid max-h-48 gap-1 overflow-y-auto rounded-md border border-border bg-card p-1">
                  {results.map((a) => (
                    <li key={`${a.location.lat},${a.location.lng}`}>
                      <button type="button" onClick={() => choose(a)} className="flex min-h-11 w-full items-start gap-2 rounded-sm px-2 py-1.5 text-start text-sm hover:bg-muted">
                        <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{a.label}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">© OpenStreetMap</p>
              </div>
            )}
          </div>

          {!noMap && (
            <div className="grid gap-2">
              <div className="relative h-64 overflow-hidden rounded-md border border-border sm:h-72">
                <PlacePickerMap value={pin} onChange={pinMoved} focus={focus} label={t("mapLabel")} onUnavailable={() => setNoMap(true)} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">{pin ? t("pinSet") : t("mapHint")}</p>
                <div className="flex gap-2">
                  {pin && <Button type="button" variant="ghost" size="sm" onClick={() => { setPin(null); setStatus(null); }}>{t("removePin")}</Button>}
                  <Button type="button" variant="outline" size="sm" onClick={usePosition}><Crosshair aria-hidden="true" />{t("myPosition")}</Button>
                </div>
              </div>
            </div>
          )}

          {suggestion && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2 text-sm">
              <span>{t("suggestion", { address: [suggestion.address, suggestion.city].filter(Boolean).join(", ") })}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => { setAddress(suggestion.address); setCity(suggestion.city); setTyped(false); setSuggestion(null); }}>{t("useSuggestion")}</Button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Field id={`${id}-address`} label={t("address")} value={address} maxLength={160} onChange={(e) => { setAddress(e.target.value); setTyped(true); }}
              error={v.error("address", t("addressError"))} />
            <Field id={`${id}-city`} label={t("city")} value={city} maxLength={60} onChange={(e) => { setCity(e.target.value); setTyped(true); }}
              error={v.error("city", t("cityError"))} />
          </div>

          <p role="status" aria-live="polite" className={cn("min-h-5 text-sm", status?.tone === "error" ? "font-medium text-danger" : "text-muted-foreground")}>{status?.text ?? ""}</p>

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending}>{editing ? t("save") : t("create")}</Button>
          </div>
        </form>}
      </dialog>
    </>
  );
}
