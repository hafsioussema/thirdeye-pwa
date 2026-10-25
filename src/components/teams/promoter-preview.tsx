"use client";

import { ArrowLeft, Circle, CircleCheck, Mail, MapPin, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { initials } from "./format";

type PromoterProfile = {
  id: string;
  name: string | null;
  bio: string | null;
  city: string | null;
  careerLevel: string;
  skills: { id: string; name: string }[];
  stats: { missions: number; ratingAvg: number; ratingCount: number; reliability: number };
  email?: string | null;
  phone?: string | null;
};

/**
 * A promoter's profile inside "Add promoter", so the PM can check them before choosing. Read-only; contact details only
 * come back from the API once the promoter is on the PM's team (or accepted on one of their offers).
 */
export function PromoterPreview({ id, picked, onToggle, onBack }: { id: string; picked: boolean; onToggle: () => void; onBack: () => void }) {
  const t = useTranslations("App.teams.dialog");
  const tLevels = useTranslations("App.profile.levels");
  const [state, setState] = React.useState<{ id: string; profile: PromoterProfile | null } | null>(null);
  const back = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    let live = true;
    api<PromoterProfile>(`/api/profiles/${id}`).then((r) => {
      if (live) setState({ id, profile: r.ok ? r.data : null });
    });
    back.current?.focus();
    return () => {
      live = false;
    };
  }, [id]);

  const loading = state?.id !== id;
  const p = loading ? null : state.profile;

  return (
    <section aria-labelledby="promoter-preview-name" className="grid gap-4">
      <Button ref={back} variant="ghost" size="sm" onClick={onBack} className="justify-self-start">
        <ArrowLeft />
        {t("back")}
      </Button>

      {loading ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">{t("profileLoading")}</p>
      ) : !p ? (
        <p role="alert" className="text-sm text-danger">{t("profileError")}</p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-pill bg-primary text-lg font-bold text-primary-foreground">
              {initials(p.name ?? "")}
            </span>
            <div className="grid min-w-0 gap-0.5">
              <h3 id="promoter-preview-name" className="truncate text-lg font-semibold">{p.name}</h3>
              <p className="text-sm text-muted-foreground">
                {t("level")}: {tLevels.has(p.careerLevel) ? tLevels(p.careerLevel) : p.careerLevel}
              </p>
            </div>
          </div>

          <dl className="grid gap-2 text-sm">
            <Row icon={<MapPin />} label={t("city")} value={p.city} />
            {p.phone !== undefined && <Row icon={<Phone />} label={t("phone")} value={p.phone} />}
            {p.email !== undefined && <Row icon={<Mail />} label={t("email")} value={p.email} />}
          </dl>
          {p.phone === undefined && <p className="text-sm text-muted-foreground">{t("contactHidden")}</p>}

          <div className="grid gap-1.5">
            <h4 className="text-sm font-semibold">{t("about")}</h4>
            <p className={p.bio ? "text-sm leading-relaxed" : "text-sm text-muted-foreground"}>{p.bio || t("noBio")}</p>
          </div>

          <div className="grid gap-1.5">
            <h4 className="text-sm font-semibold">{t("skillsTitle")}</h4>
            {p.skills.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {p.skills.map((s) => (
                  <li key={s.id} className="rounded-pill bg-muted px-2.5 py-1 text-sm">{s.name}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noSkills")}</p>
            )}
          </div>

          <dl className="grid grid-cols-3 gap-2 text-center">
            <Stat label={t("missions")} value={String(p.stats.missions)} />
            <Stat label={t("rating")} value={p.stats.ratingCount ? `${p.stats.ratingAvg.toFixed(1)} / 5` : t("noRating")} />
            <Stat label={t("reliability")} value={`${Math.round(p.stats.reliability)} %`} />
          </dl>

          <Button variant={picked ? "outline" : "default"} onClick={onToggle} aria-pressed={picked}>
            {picked ? <CircleCheck /> : <Circle />}
            {picked ? t("selected") : t("select")}
          </Button>
        </>
      )}
    </section>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className="text-muted-foreground [&_svg]:size-4">{icon}</span>
      <dt className="sr-only">{label}</dt>
      <dd className={value ? "" : "text-muted-foreground"}>{value || "-"}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5 rounded-md bg-muted px-2 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold">{value}</dd>
    </div>
  );
}
