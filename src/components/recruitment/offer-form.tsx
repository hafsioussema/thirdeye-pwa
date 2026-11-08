"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { OFFER_MAX_DAYS, addDays, dayOf, offerDateIssues } from "@/lib/offers/dates";
import { TUNISIA_REGIONS_MAP } from "@/lib/constants/tunisia-regions";

type SkillOption = { id: string; name: string; category: string };

/** A store of the PM's Team map (src/lib/teams/map.ts, knownStores). */
export type StoreOption = { key: string; name: string; location: { lat: number; lng: number } };
type OfferStore = { name: string; location: { lat: number; lng: number } };

const SAVED_STORE = "saved";
const sameStore = (a: OfferStore, b: OfferStore) =>
  a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.location.lat.toFixed(5) === b.location.lat.toFixed(5) && a.location.lng.toFixed(5) === b.location.lng.toFixed(5);

type OfferFormProps = {
  mode: "create" | "edit";
  initial?: {
    id?: string;
    title: string;
    description: string;
    headcount: number;
    city: string;
    startDate: string;
    endDate: string;
    days: string[];
    from: string;
    to: string;
    payCents: number;
    payUnit: "HOUR" | "DAY" | "MISSION";
    minLevel: string;
    requiredSkills: string[];
    store?: OfferStore | null;
  };
  skillOptions: SkillOption[];
  /** Stores to pick from (offers for promoters). Left out: no store field. */
  stores?: StoreOption[];
  onSuccess: () => void;
  onCancel: () => void;
};

const categories = ["TERRAIN", "VENTE", "ANIMATION", "GESTION", "LOGISTIQUE", "LANGUES"] as const;
const daysOfWeek = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

/** Week days covered by a yyyy-mm-dd period (all seven from one week on), or null while the period is incomplete or reversed. */
function daysInPeriod(start: string, end: string): string[] | null {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  const covered = new Set<string>();
  for (let t = from; t <= to && covered.size < 7; t += 86_400_000) covered.add(daysOfWeek[(new Date(t).getUTCDay() + 6) % 7]);
  return daysOfWeek.filter((d) => covered.has(d));
}
/** The store sent with the offer: the picked one, or null to have none. */
function chosenStore(options: (StoreOption | (OfferStore & { key: string }))[], key: string): OfferStore | null {
  const s = options.find((x) => x.key === key);
  return s ? { name: s.name, location: { lat: s.location.lat, lng: s.location.lng } } : null;
}

const payUnits = ["HOUR", "DAY", "MISSION"] as const;
const levels = ["BEGINNER", "CONFIRMED", "SENIOR"] as const;

type ErrorPayload = { code?: string; fields?: string[]; message?: string | string[] };
type FormError = { summary: string; fields: Record<string, string> };

const DATE_ISSUES = new Set(["startRequired", "startPast", "startTooFar", "endRequired", "endBeforeStart", "tooLong"]);

/** Server issues come as "path: message" (src/lib/http/route.ts): point each one at the field the PM can fix. */
function validationFields(payload: ErrorPayload, t: (key: string) => string): Record<string, string> {
  const messages = Array.isArray(payload.message) ? payload.message : typeof payload.message === "string" ? [payload.message] : [];
  const issues = messages.filter((m) => m.includes(":")).map((m) => {
    const [path, ...rest] = m.split(":");
    return { path: path.trim(), message: rest.join(":").trim() };
  });
  const fields: Record<string, string> = {};
  for (const { path, message } of issues.length ? issues : (payload.fields ?? []).map((path) => ({ path, message: "" }))) {
    // Date rules (src/lib/offers/dates.ts) come back as their code: show the same sentence as the form does.
    if ((path === "startDate" || path === "endDate") && DATE_ISSUES.has(message)) fields[path] = t(`errors.${message}`);
    else if (path === "schedule.days" || path.startsWith("schedule.days.")) fields.days = t("errors.daysRequired");
    else if (path === "schedule.to" || path === "schedule.from") fields[path.split(".")[1]] = t("errors.toBeforeFrom");
    else if (path === "endDate") fields.endDate = t("errors.endBeforeStart");
    else if (path === "requiredSkills") fields.skills = t("errors.invalidSkills");
    else if (path === "city") fields.city = t("errors.fieldInvalid");
    else fields[path.split(".")[0]] = t("errors.fieldInvalid");
  }
  return fields;
}

function errorFor(result: { status: number; data: unknown }, t: (key: string) => string): FormError {
  const payload = typeof result.data === "object" && result.data !== null ? (result.data as ErrorPayload) : {};
  if (result.status === 0) return { summary: t("errors.network"), fields: {} };
  if (result.status === 401) return { summary: t("errors.session"), fields: {} };
  if (result.status === 403) {
    if (payload.code === "NOT_HIRED") return { summary: t("errors.notHired"), fields: {} };
    return { summary: t("errors.unauthorized"), fields: {} };
  }
  if (result.status === 409) {
    if (payload.code === "ALREADY_PUBLISHED") return { summary: t("errors.alreadyPublished"), fields: {} };
    return { summary: t("errors.notDraft"), fields: {} };
  }
  if (payload.code === "INVALID_SKILLS") return { summary: t("errors.invalidSkills"), fields: { skills: t("errors.invalidSkills") } };
  if (payload.code === "VALIDATION_ERROR" || result.status === 400) {
    return { summary: t("errors.validation"), fields: validationFields(payload, t) };
  }
  return { summary: result.status >= 500 ? t("errors.network") : t("errors.create"), fields: {} };
}

export function OfferForm({ mode, initial, skillOptions, stores, onSuccess, onCancel }: OfferFormProps) {
  const t = useTranslations("recruitment.offers");
  const [pending, setPending] = React.useState(false);
  // The saved store stays pickable even when it is no longer on the Team map.
  const savedStore = initial?.store ?? null;
  const savedKey = savedStore ? (stores?.find((s) => sameStore(s, savedStore))?.key ?? SAVED_STORE) : "";
  const storeOptions = savedKey === SAVED_STORE && savedStore ? [{ key: SAVED_STORE, ...savedStore }, ...(stores ?? [])] : (stores ?? []);
  const [storeKey, setStoreKey] = React.useState(savedKey);
  const [selectedSkillIds, setSelectedSkillIds] = React.useState(() => new Set(initial?.requiredSkills ?? []));
  const [selectedDays, setSelectedDays] = React.useState(() => new Set(initial?.days ?? []));
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [summaryError, setSummaryError] = React.useState<string | null>(null);
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const formRef = React.useRef<HTMLFormElement>(null);

  const governorates = React.useMemo(() => Object.keys(TUNISIA_REGIONS_MAP), []);

  const [governorate, setGovernorate] = React.useState<string>(() => {
    if (!initial?.city) return "Tunis";
    const parts = initial.city.split(",").map((s) => s.trim());
    if (TUNISIA_REGIONS_MAP[parts[0]]) return parts[0];
    const found = Object.keys(TUNISIA_REGIONS_MAP).find((g) => initial.city.toLowerCase().includes(g.toLowerCase()));
    return found || "Tunis";
  });

  const [delegation, setDelegation] = React.useState<string>(() => {
    if (!initial?.city) return TUNISIA_REGIONS_MAP["Tunis"]?.[0] || "";
    const parts = initial.city.split(",").map((s) => s.trim());
    const gov = TUNISIA_REGIONS_MAP[parts[0]] ? parts[0] : (Object.keys(TUNISIA_REGIONS_MAP).find((g) => initial.city.toLowerCase().includes(g.toLowerCase())) || "Tunis");
    const dels = TUNISIA_REGIONS_MAP[gov] || [];
    if (parts[1] && dels.includes(parts[1])) return parts[1];
    return dels[0] || "";
  });

  function showError(summary: string, fields: Record<string, string> = {}) {
    setSummaryError(summary);
    setFieldErrors(fields);
    requestAnimationFrame(() => {
      summaryRef.current?.focus({ preventScroll: true });
      // Bring the first flagged field into view; the summary alone sits far above the days and times.
      const first = formRef.current?.querySelector('[aria-invalid="true"], [data-invalid="true"]');
      (first ?? summaryRef.current)?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }

  function toggleSkill(skillId: string, checked: boolean) {
    setFieldErrors((current) => ({ ...current, skills: "" }));
    setSelectedSkillIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(skillId);
      } else {
        next.delete(skillId);
      }
      return next;
    });
  }

  // Picking the dates ticks every day they cover; the PM then unticks the days off. Saved days of an offer being
  // edited stay as they are until a date changes.
  const today = dayOf(new Date())!;
  const initialStart = initial?.startDate?.split("T")[0] ?? "";
  const initialEnd = initial?.endDate?.split("T")[0] ?? "";
  const period = React.useRef({ start: initialStart, end: initialEnd });
  const ticked = React.useRef(`${initialStart}|${initialEnd}`); // period whose days were last ticked
  function changeDate(which: "start" | "end", value: string) {
    period.current[which] = value;
    // Live check of the dates; "required" waits for the submit so an empty end date isn't flagged while typing the start.
    const live = dateErrors(period.current.start, period.current.end);
    setFieldErrors((current) => ({
      ...current,
      startDate: live.startDate && !live.startDate.required ? live.startDate.text : "",
      endDate: live.endDate && !live.endDate.required ? live.endDate.text : "",
    }));
    const key = `${period.current.start}|${period.current.end}`;
    const days = daysInPeriod(period.current.start, period.current.end);
    // Same period as last time (e.g. leaving the field): keep the days the PM unticked.
    if (!days || key === ticked.current) return;
    ticked.current = key;
    setSelectedDays(new Set(days));
    setFieldErrors((current) => ({ ...current, days: "" }));
  }

  /** Messages for the date rules shared with the API. The start rules only apply to a new or changed start date. */
  function dateErrors(start: string, end: string) {
    const issues = offerDateIssues(start, end, { checkStart: mode === "create" || start !== initialStart });
    const text = (issue?: string) => (issue ? { text: t(`errors.${issue}`), required: issue.endsWith("Required") } : undefined);
    return { startDate: text(issues.startDate), endDate: text(issues.endDate) };
  }

  function toggleDay(day: string, checked: boolean) {
    setFieldErrors((current) => ({ ...current, days: "" }));
    setSelectedDays((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(day);
      } else {
        next.delete(day);
      }
      return next;
    });
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const start = String(f.get("startDate") ?? "");
    const end = String(f.get("endDate") ?? "");
    const local: Record<string, string> = {};
    if (selectedDays.size === 0) local.days = t("errors.daysRequired");
    const dates = dateErrors(start, end);
    if (dates.startDate) local.startDate = dates.startDate.text;
    if (dates.endDate) local.endDate = dates.endDate.text;
    if (Object.keys(local).length) {
      showError(t("errors.validation"), local);
      return;
    }
    setPending(true);
    setSummaryError(null);
    setFieldErrors({});

    const payTND = parseFloat(String(f.get("payTND") || "0"));
    const payCents = Math.round(payTND * 1000);
    const cityValue = (delegation ? `${governorate}, ${delegation}` : governorate).trim();

    const body = {
      title: String(f.get("title")).trim(),
      description: String(f.get("description")).trim(),
      headcount: parseInt(String(f.get("headcount")), 10),
      city: cityValue,
      startDate: new Date(String(f.get("startDate"))).toISOString(),
      endDate: new Date(String(f.get("endDate"))).toISOString(),
      schedule: {
        days: [...selectedDays],
        from: String(f.get("from")),
        to: String(f.get("to")),
      },
      payCents,
      payUnit: String(f.get("payUnit")),
      requiredSkills: [...selectedSkillIds],
      minLevel: String(f.get("minLevel")),
      ...(stores && { store: chosenStore(storeOptions, storeKey) }),
    };

    const url = mode === "create" ? "/api/offers" : `/api/offers/${initial?.id}`;
    const method = mode === "create" ? "POST" : "PATCH";
    const result = await api(url, { method, body });
    setPending(false);

    if (result.ok) {
      onSuccess();
    } else {
      const error = errorFor(result, t);
      showError(error.summary, error.fields);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-5">
      {summaryError && (
        <div ref={summaryRef} tabIndex={-1} role="alert" aria-live="assertive" className="rounded-sm border border-danger bg-danger-soft p-3 text-sm font-medium text-danger">
          {summaryError}
        </div>
      )}
      <Field id="offer-title" name="title" required defaultValue={initial?.title} label={t("form.title")} maxLength={160} error={fieldErrors.title} />
      <div className="grid gap-1.5">
        <Label htmlFor="offer-description">{t("form.description")}</Label>
        <textarea
          id="offer-description"
          name="description"
          rows={5}
          maxLength={5000}
          required
          defaultValue={initial?.description}
          aria-invalid={fieldErrors.description ? true : undefined}
          aria-describedby={fieldErrors.description ? "offer-description-error" : undefined}
          className="w-full rounded-sm border border-input bg-card px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {fieldErrors.description && (
          <p id="offer-description-error" role="alert" className="text-sm font-medium text-danger">
            {fieldErrors.description}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="offer-headcount" name="headcount" type="number" min={1} max={200} required defaultValue={initial?.headcount ?? 1} label={t("form.headcount")} error={fieldErrors.headcount} />
        <div className="grid gap-1.5">
          <Label htmlFor="offer-governorate">Gouvernorat (Tunisie) *</Label>
          <select
            id="offer-governorate"
            name="governorate"
            value={governorate}
            onChange={(e) => {
              const newGov = e.target.value;
              setGovernorate(newGov);
              const dels = TUNISIA_REGIONS_MAP[newGov] || [];
              setDelegation(dels[0] || "");
            }}
            className="min-h-11 rounded-sm border border-input bg-card px-4 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
          >
            {governorates.map((gov) => (
              <option key={gov} value={gov}>
                {gov}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="offer-delegation">Délégation / Ville *</Label>
          <select
            id="offer-delegation"
            name="delegation"
            value={delegation}
            onChange={(e) => setDelegation(e.target.value)}
            className="min-h-11 rounded-sm border border-input bg-card px-4 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
          >
            {(TUNISIA_REGIONS_MAP[governorate] || []).map((del) => (
              <option key={del} value={del}>
                {del}
              </option>
            ))}
          </select>
        </div>
      </div>
      <input type="hidden" name="city" value={delegation ? `${governorate}, ${delegation}` : governorate} />
      {stores && (
        <div className="grid gap-1.5">
          <Label htmlFor="offer-store">{t("form.store")}</Label>
          <select
            id="offer-store"
            value={storeKey}
            onChange={(e) => setStoreKey(e.target.value)}
            aria-describedby="offer-store-hint"
            className="min-h-11 rounded-sm border border-input bg-card px-4 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">{t("form.storeNone")}</option>
            {storeOptions.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
              </option>
            ))}
          </select>
          <p id="offer-store-hint" className="text-sm text-muted-foreground">
            {storeOptions.length ? t("form.storeHint") : t("form.storeEmpty")}
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="offer-startDate" name="startDate" type="date" required defaultValue={initial?.startDate?.split("T")[0]} min={mode === "create" ? today : undefined} max={mode === "create" ? addDays(today, OFFER_MAX_DAYS) : undefined} onChange={(e) => changeDate("start", e.currentTarget.value)} onBlur={(e) => changeDate("start", e.currentTarget.value)} label={t("form.startDate")} error={fieldErrors.startDate} />
        <Field id="offer-endDate" name="endDate" type="date" required defaultValue={initial?.endDate?.split("T")[0]} min={mode === "create" ? today : undefined} onChange={(e) => changeDate("end", e.currentTarget.value)} onBlur={(e) => changeDate("end", e.currentTarget.value)} label={t("form.endDate")} error={fieldErrors.endDate} />
      </div>
      <fieldset
        aria-describedby={fieldErrors.days ? "offer-days-error" : undefined}
        data-invalid={fieldErrors.days ? "true" : undefined}
        className={`grid gap-3 rounded-md border p-4 ${fieldErrors.days ? "border-danger bg-danger-soft/40" : "border-input"}`}
      >
        <legend className="px-1 font-semibold">{t("form.days")}</legend>
        {selectedDays.size > 0 && <p className="text-sm text-muted-foreground">{t("form.daysHint")}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {daysOfWeek.map((day) => (
            <div key={day} className="flex min-h-11 items-center gap-3 rounded-sm px-2 py-1 outline-none hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
              <input id={`offer-day-${day}`} type="checkbox" checked={selectedDays.has(day)} onChange={(e) => toggleDay(day, e.currentTarget.checked)} className="size-5 accent-primary" />
              <label htmlFor={`offer-day-${day}`} className="flex min-h-11 flex-1 cursor-pointer items-center">
                {t(`daysOfWeek.${day}`)}
              </label>
            </div>
          ))}
        </div>
        {fieldErrors.days && (
          <p id="offer-days-error" role="alert" className="text-sm font-medium text-danger">
            {fieldErrors.days}
          </p>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="offer-from" name="from" type="time" required defaultValue={initial?.from ?? "09:00"} label={t("form.from")} error={fieldErrors.from} />
        <Field id="offer-to" name="to" type="time" required defaultValue={initial?.to ?? "17:00"} label={t("form.to")} error={fieldErrors.to} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="offer-payTND" name="payTND" type="number" step="0.001" min={0} required defaultValue={initial?.payCents ? (initial.payCents / 1000).toFixed(3) : undefined} label={t("form.payCents")} error={fieldErrors.payCents} />
        <div className="grid gap-1.5">
          <Label htmlFor="offer-payUnit">{t("form.payUnit")}</Label>
          <select
            id="offer-payUnit"
            name="payUnit"
            required
            defaultValue={initial?.payUnit ?? "DAY"}
            aria-invalid={fieldErrors.payUnit ? true : undefined}
            aria-describedby={fieldErrors.payUnit ? "offer-payUnit-error" : undefined}
            className="min-h-11 rounded-sm border border-input bg-card px-4 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {payUnits.map((unit) => (
              <option key={unit} value={unit}>
                {t(`payUnits.${unit}`)}
              </option>
            ))}
          </select>
          {fieldErrors.payUnit && (
            <p id="offer-payUnit-error" role="alert" className="text-sm font-medium text-danger">
              {fieldErrors.payUnit}
            </p>
          )}
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="offer-minLevel">{t("form.minLevel")}</Label>
        <select
          id="offer-minLevel"
          name="minLevel"
          required
          defaultValue={initial?.minLevel ?? "BEGINNER"}
          aria-invalid={fieldErrors.minLevel ? true : undefined}
          aria-describedby={fieldErrors.minLevel ? "offer-minLevel-error" : undefined}
          className="min-h-11 rounded-sm border border-input bg-card px-4 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {levels.map((level) => (
            <option key={level} value={level}>
              {t(`levels.${level}`)}
            </option>
          ))}
        </select>
        {fieldErrors.minLevel && (
          <p id="offer-minLevel-error" role="alert" className="text-sm font-medium text-danger">
            {fieldErrors.minLevel}
          </p>
        )}
      </div>
      <fieldset aria-describedby={fieldErrors.skills ? "offer-skills-error" : undefined} className="grid gap-3 rounded-md border border-input p-4">
        <legend className="px-1 font-semibold">{t("form.skills")}</legend>
        {categories.map((category) => {
          const options = skillOptions.filter((skill) => skill.category === category);
          if (!options.length) return null;
          return (
            <fieldset key={category} className="grid gap-1 border-t border-border pt-3">
              <legend className="text-sm font-semibold">{t(`categories.${category}`)}</legend>
              {options.map((skill) => (
                <div key={skill.id} className="flex min-h-11 items-center gap-3 rounded-sm px-2 py-1 outline-none hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                  <input id={`offer-skill-${skill.id}`} type="checkbox" checked={selectedSkillIds.has(skill.id)} onChange={(e) => toggleSkill(skill.id, e.currentTarget.checked)} className="size-5 accent-primary" />
                  <label htmlFor={`offer-skill-${skill.id}`} className="flex min-h-11 flex-1 cursor-pointer items-center">
                    {skill.name}
                  </label>
                </div>
              ))}
            </fieldset>
          );
        })}
        {fieldErrors.skills && (
          <p id="offer-skills-error" role="alert" className="text-sm font-medium text-danger">
            {fieldErrors.skills}
          </p>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? t("form.submitting") : t("form.submit")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("form.cancel")}
        </Button>
      </div>
    </form>
  );
}
