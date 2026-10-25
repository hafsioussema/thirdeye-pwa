"use client";

import { CircleDot, ImagePlus, Presentation, RectangleVertical, Rows3, Smartphone, Tent, Trash2, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { type CatalogStore, LOGO_TYPES, MAX_LOGO_BYTES, NEW_STAND_COLOURS, STAND_TEMPLATES, type StandConfig, type StandTemplate } from "@/lib/stores/schemas";
import { shiftDay } from "@/lib/teams/cover";
import type { FloorSpot, TeamMember } from "@/lib/teams/schemas";
import { type MapStore, standKey } from "@/lib/teams/map";
import { cn } from "@/lib/utils";
import { type Added, addToStand, firstDay, PromoterPicker, StandMembers, standMembers } from "./stand-team";
import { type FileMode, uploadStoreFile, useLogo, useLogoSrc } from "./store-files";

// The 3D preview (three.js) is only downloaded when the editor opens.
const StandPreview = dynamic(() => import("./walk/stand-preview"), { ssr: false, loading: () => <div className="absolute inset-0 animate-pulse bg-muted" /> });

const ICONS: Record<StandTemplate, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  counter: Presentation,
  island: CircleDot,
  totem: RectangleVertical,
  endcap: Rows3,
  popup: Tent,
  telecom: Smartphone,
};

/**
 * The store in the shared catalog, so stands can be made in it: as it is when it is there, otherwise added now (or
 * found, if another PM just added it). Null when that failed.
 */
export async function inCatalog(store: MapStore): Promise<MapStore | null> {
  if (store.catalog) return store;
  const body = { name: store.name, location: { lat: store.lat, lng: store.lng }, ...(store.footprint && { footprint: store.footprint }) };
  const r = await api<CatalogStore>("/api/stores", { method: "POST", body });
  let c: CatalogStore | null = r.ok ? r.data : null;
  if (!c && r.status === 409) {
    const all = await api<CatalogStore[]>("/api/stores/catalog");
    c = all.ok ? (all.data.find((x) => x.key === store.key) ?? null) : null;
  }
  return c && { ...store, catalog: { id: c.id, mine: c.mine, stands: c.stands, scan: c.scan } };
}

/** What the editor opens on: a stand to customize, or a new one (maybe named after a place, maybe at a spot). */
export type StandDraft = { stand: StandConfig | null; name?: string; spot?: FloorSpot | null };

type Logo = { file: File; image: ImageBitmap; src: string } | null;

/**
 * Add a stand from a template, or customize one: its model, name, slogan, brand colours and logo, with a 3D preview
 * that follows the form. A full-screen sheet on phones, a centred dialog from 640px (native <dialog>). Saved to the
 * shared catalog store; the logo goes to the store's folder (Vercel Blob, or the local disk in development).
 * Its promoters too: those on it (change their days or stand, take them off it, at once) and new ones picked for
 * chosen days, added once the stand is saved (stand-team.tsx).
 */
export function StandEditor({ store, team, today, day, draft, onClose, onSaved }: {
  /** A store of the shared catalog. */
  store: MapStore;
  /** The caller's team (who is on the stand, who works nearby). */
  team: TeamMember[];
  today: string;
  /** The map's day: the first day offered for new promoters. */
  day: string;
  draft: StandDraft;
  onClose: () => void;
  /** After saving: the store as the server now has it, the stand's key, and how adding its new promoters went. */
  onSaved: (store: CatalogStore, key: string, team?: Added) => void;
}) {
  const t = useTranslations("App.teams.map.stands");
  const tTeam = useTranslations("App.teams.map.standTeam");
  const router = useRouter();
  const storeId = store.catalog!.id;
  const dialog = React.useRef<HTMLDialogElement>(null);
  const initial = draft.stand;
  const [template, setTemplate] = React.useState<StandTemplate>(initial?.template ?? "counter");
  const [name, setName] = React.useState(initial?.name ?? draft.name ?? "");
  const [tagline, setTagline] = React.useState(initial?.tagline ?? "");
  const [primary, setPrimary] = React.useState(initial?.primary ?? NEW_STAND_COLOURS.primary);
  const [accent, setAccent] = React.useState(initial?.accent ?? NEW_STAND_COLOURS.accent);
  const [logo, setLogo] = React.useState<Logo>(null);
  const [dropLogo, setDropLogo] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [noPreview, setNoPreview] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);
  const savedLogo = useLogoSrc(dropLogo ? null : (initial?.logoUrl ?? null));
  const logoSrc = logo?.src ?? savedLogo;
  const savedImage = useLogo(dropLogo || logo ? null : (initial?.logoUrl ?? null));
  // Once saved (even if its logo failed to upload), saving again changes this stand.
  const [current, setCurrent] = React.useState<StandConfig | null>(initial);
  // New promoters for the stand, added once it is saved.
  const start = firstDay(day, today);
  const [from, setFrom] = React.useState(start);
  const [to, setTo] = React.useState(shiftDay(start, 6));
  const [picked, setPicked] = React.useState<string[]>([]);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  // Who is on it already: the stand being customized, or the place being branded.
  const onItKey = current?.key ?? (draft.name ? standKey(draft.name) : null);
  const onIt = onItKey ? standMembers(team, store, onItKey) : [];
  const teamStand = React.useMemo(() => ({ key: standKey(name), name: name.trim() || null, template, tagline: tagline.trim() || null }), [name, template, tagline]);

  React.useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  React.useEffect(() => () => {
    if (logo) URL.revokeObjectURL(logo.src);
  }, [logo]);

  const config = React.useMemo(
    () => ({ template, name: name.trim() || t("editor.namePlaceholder"), tagline: tagline.trim() || null, primary, accent }),
    [template, name, tagline, primary, accent, t],
  );

  async function pickLogo(f: File) {
    setError(null);
    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    if (!(ext in LOGO_TYPES)) return setError(t("errors.logoFormat"));
    if (f.size > MAX_LOGO_BYTES) return setError(t("errors.logoSize"));
    try {
      const image = await createImageBitmap(f);
      setLogo({ file: f, image, src: URL.createObjectURL(f) });
      setDropLogo(false);
    } catch {
      setError(t("errors.logoFormat"));
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setNameError(t("errors.name"));
    setSaving(true);
    setError(null);
    setNameError(null);
    const body = { name: name.trim(), template, primary, accent };
    const r = current
      ? await api<CatalogStore>(`/api/stores/${storeId}/stands/${current.id}`, { method: "PATCH", body: { ...body, tagline: tagline.trim() || null } })
      : await api<CatalogStore>(`/api/stores/${storeId}/stands`, { method: "POST", body: { ...body, ...(tagline.trim() && { tagline: tagline.trim() }), ...(draft.spot && { spot: draft.spot }) } });
    if (!r.ok) {
      setSaving(false);
      if (r.status === 409) return setNameError(t("errors.exists"));
      return setError(r.network ? t("errors.network") : r.status === 400 ? t("errors.invalid") : r.status === 404 ? t("errors.gone") : t("errors.generic"));
    }
    let saved = r.data;
    const key = standKey(body.name);
    const stand = saved.stands.find((s) => s.key === key);
    if (stand) setCurrent(stand);
    let logoError: string | null = null;
    try {
      if (stand && logo) {
        const how = await api<{ mode: FileMode }>(`/api/stores/${storeId}/scan`);
        if (!how.ok) throw new Error(how.status === 503 ? "storage" : "generic");
        const ext = logo.file.name.split(".").pop()!.toLowerCase() as keyof typeof LOGO_TYPES;
        setProgress(0);
        const url = await uploadStoreFile(storeId, how.data.mode, `logo-${Date.now()}.${ext}`, logo.file, LOGO_TYPES[ext], setProgress);
        const done = await api<CatalogStore>(`/api/stores/${storeId}/stands/${stand.id}`, { method: "PATCH", body: { logoUrl: url } });
        if (!done.ok) throw new Error("generic");
        saved = done.data;
      } else if (stand && dropLogo && initial?.logoUrl) {
        const done = await api<CatalogStore>(`/api/stores/${storeId}/stands/${stand.id}`, { method: "PATCH", body: { logoUrl: null } });
        if (done.ok) saved = done.data;
      }
    } catch (err) {
      const m = (err as Error).message;
      logoError = m === "storage" ? t("errors.storage") : m === "network" ? t("errors.network") : t("errors.logoUpload");
    }
    // Then its new promoters, on the stand under its saved name, whatever happened to the logo.
    const added = picked.length ? await addToStand(store, body.name, picked, from, to) : undefined;
    if (added) setPicked([]);
    setSaving(false);
    setProgress(null);
    if (logoError) {
      // The stand (and its promoters) are saved; only its logo is missing: say so and stay open to try again.
      setError(logoError);
      onSaved(saved, key, added);
      return;
    }
    dialog.current?.close();
    onSaved(saved, key, added);
  }

  function teamChanged(message: string) {
    startTransition(() => {
      setNotice(message);
      router.refresh();
    });
  }

  const previewLogo = logo?.image ?? (dropLogo ? null : savedImage);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="stand-editor-title"
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[92dvh] sm:max-w-3xl sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
        <div className="grid gap-1">
          <h2 id="stand-editor-title" className="text-xl font-bold">{initial ? t("editor.editTitle", { name: initial.name }) : draft.name ? t("editor.brandTitle", { name: draft.name }) : t("editor.addTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("editor.lead")}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("editor.close")}><X /></Button>
      </header>

      <form onSubmit={save} className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto]" noValidate>
        <div className="relative grid min-h-0 content-start gap-5 overflow-y-auto px-4 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:px-6">
          {/* The preview first on phones (it shows what the choices do), beside the form from 640px. */}
          {!noPreview && (
            <div className="grid content-start gap-1.5 sm:order-2">
              <div className="relative h-56 overflow-hidden rounded-md border border-input bg-muted sm:sticky sm:top-0 sm:h-80">
                <StandPreview config={config} logo={previewLogo} onFail={() => setNoPreview(true)} />
              </div>
              <p className="text-xs text-muted-foreground">{t("editor.previewHint")}</p>
            </div>
          )}

          <div className="grid content-start gap-5 sm:order-1">
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("editor.template")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {STAND_TEMPLATES.map((k) => {
                  const Icon = ICONS[k];
                  const active = k === template;
                  return (
                    <label
                      key={k}
                      className={cn(
                        "flex min-h-14 cursor-pointer items-start gap-2 rounded-md border px-3 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                        active ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted",
                      )}
                    >
                      <input type="radio" name="stand-template" value={k} checked={active} onChange={() => setTemplate(k)} className="sr-only" aria-describedby={`stand-template-${k}`} />
                      <Icon className={cn("mt-0.5 size-5 shrink-0", active ? "text-primary" : "text-muted-foreground")} aria-hidden={true} />
                      <span className="grid min-w-0">
                        <span className="font-semibold">{t(`templates.${k}.name`)}</span>
                        <span id={`stand-template-${k}`} className="text-xs text-muted-foreground">{t(`templates.${k}.hint`)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Field id="stand-name" label={t("editor.name")} hint={t("editor.nameHint")} error={nameError ?? undefined} value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} autoComplete="off" />
            <Field id="stand-tagline" label={t("editor.tagline")} value={tagline} maxLength={80} onChange={(e) => setTagline(e.target.value)} autoComplete="off" />

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("editor.colours")}</legend>
              <div className="grid grid-cols-2 gap-3">
                {([["stand-primary", t("editor.primary"), primary, setPrimary], ["stand-accent", t("editor.accent"), accent, setAccent]] as const).map(([id, label, value, set]) => (
                  <div key={id} className="flex items-center gap-2">
                    <input
                      id={id}
                      type="color"
                      value={value.toLowerCase()}
                      onChange={(e) => set(e.target.value.toUpperCase())}
                      className="h-11 w-14 shrink-0 cursor-pointer rounded-md border border-input bg-card p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    />
                    <label htmlFor={id} className="grid text-sm">
                      <span className="font-medium">{label}</span>
                      <span className="font-mono text-xs text-muted-foreground">{value.toUpperCase()}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-2">
              <span id="stand-logo-label" className="text-sm font-medium">{t("editor.logo")}</span>
              <div className="flex flex-wrap items-center gap-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-md border border-input bg-card">
                  {logoSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimisable image
                    <img src={logoSrc} alt={t("editor.logoAlt")} className="size-full object-contain p-1" />
                  ) : (
                    <ImagePlus className="size-6 text-muted-foreground" aria-hidden="true" />
                  )}
                </div>
                <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-labelledby="stand-logo-label" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pickLogo(f); }} />
                <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}>
                  <ImagePlus />{t(logoSrc ? "editor.changeLogo" : "editor.chooseLogo")}
                </Button>
                {logoSrc && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setLogo(null); setDropLogo(true); }}>
                    <Trash2 />{t("editor.removeLogo")}
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">{t("editor.logoHint")}</p>
            </div>

            {progress !== null && (
              <div className="grid gap-1">
                <div role="progressbar" aria-label={t("editor.uploadingLogo")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-pill bg-muted">
                  <div className="h-full origin-left bg-primary transition-transform motion-reduce:transition-none" style={{ transform: `scaleX(${progress / 100})` }} />
                </div>
                <p aria-live="polite" className="text-sm text-muted-foreground">{t("editor.uploading", { pct: progress })}</p>
              </div>
            )}
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
          </div>

          {/* Its promoters, full width under the model and the preview. */}
          <div className="grid content-start gap-4 border-t border-border pt-4 sm:order-3 sm:col-span-2">
            <p aria-live="polite" className={cn("text-sm font-medium text-success", !notice && "sr-only")}>{notice}</p>
            {onItKey !== null && (
              <section aria-labelledby="stand-editor-now" className="grid gap-2">
                <h3 id="stand-editor-now" className="font-semibold">{tTeam("sectionNow")}</h3>
                <StandMembers members={onIt} store={store} today={today} onChanged={teamChanged} />
              </section>
            )}
            <section aria-labelledby="stand-editor-add" className="grid gap-2">
              <h3 id="stand-editor-add" className="font-semibold">{onItKey !== null ? tTeam("sectionAdd") : tTeam("section")}</h3>
              <p className="text-sm text-muted-foreground">{tTeam("sectionLead")}</p>
              <PromoterPicker id="stand-editor-team" stand={teamStand} store={store} team={team} today={today} from={from} to={to}
                onFrom={(v) => { setFrom(v); setPicked([]); }} onTo={(v) => { setTo(v); setPicked([]); }} picked={picked} onPicked={setPicked} />
            </section>
          </div>
        </div>

        <footer className="flex flex-wrap gap-2 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-6 sm:pb-5">
          <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => dialog.current?.close()}>{t("editor.cancel")}</Button>
          <Button type="submit" className="flex-1 sm:flex-none" disabled={saving} aria-busy={saving}>
            {saving ? t("editor.saving") : t(initial ? "editor.save" : "editor.add")}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
