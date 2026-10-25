"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Circle, CheckCircle2, Clock, Mail, MapPin, Pencil, Phone, ShieldCheck, Star, Target, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { computeLevel } from "@/lib/career/compute";
import { ProfileWizard, type SkillOption } from "./profile-wizard";

export type AgentProfileData = {
  name: string;
  email: string;
  phone: string;
  city: string;
  bio: string;
  careerLevel: string;
  skills: SkillOption[];
  stats: { missions: number; hours: number; ratingAvg: number; ratingCount: number; reliability: number };
};

const CATEGORY_ORDER = ["TERRAIN", "VENTE", "ANIMATION", "GESTION", "LOGISTIQUE", "LANGUES"];

/** The agent's own profile: read view first, the profile wizard (pre-filled form or CV import) to edit it. */
export function AgentProfile({ profile, skillOptions }: { profile: AgentProfileData; skillOptions: SkillOption[] }) {
  const t = useTranslations("App.profile");
  const tRoles = useTranslations("App.roles");
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [saved, setSaved] = React.useState(false);

  if (editing) {
    return (
      <div className="grid justify-items-center">
        <ProfileWizard
          directAccess
          initial={{ name: profile.name, phone: profile.phone, city: profile.city, bio: profile.bio, skills: profile.skills, skillOptions }}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setSaved(true);
            router.refresh();
          }}
        />
      </div>
    );
  }

  const initials = profile.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const byCategory = CATEGORY_ORDER.map((c) => [c, profile.skills.filter((s) => s.category === c)] as const).filter(([, list]) => list.length);
  const { stats } = profile;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t("title")}
        lead={t("lead")}
        className="mb-0"
        action={
          <Button
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
          >
            <Pencil />
            {t("edit")}
          </Button>
        }
      />

      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success bg-success-soft p-4 text-success">
          <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
          {t("saved")}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Identity and contact */}
        <Card className="grid content-start gap-6">
          <div className="grid justify-items-center gap-3 text-center">
            <span aria-hidden="true" className="grid size-20 place-items-center rounded-pill bg-primary text-2xl font-bold text-primary-foreground">
              {initials}
            </span>
            <div className="grid gap-1">
              <p className="text-xl font-semibold">{profile.name}</p>
              <p className="text-muted-foreground">{tRoles("SALES_PROMOTER")}</p>
            </div>
            <Badge className="bg-muted text-foreground">
              {t("level")} : {t.has(`levels.${profile.careerLevel}`) ? t(`levels.${profile.careerLevel}`) : profile.careerLevel}
            </Badge>
          </div>

          <div className="grid gap-4 border-t border-border pt-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("contact")}</h2>
            <dl className="grid gap-4">
              <ContactRow icon={<Mail />} label={t("email")} value={profile.email} empty={t("notSet")} />
              <ContactRow icon={<Phone />} label={t("phone")} value={profile.phone} empty={t("notSet")} />
              <ContactRow icon={<MapPin />} label={t("city")} value={profile.city} empty={t("notSet")} />
            </dl>
          </div>
        </Card>

        <div className="grid content-start gap-6 lg:col-span-2">
          <Card className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("about")}</h2>
            {profile.bio ? (
              <p className="whitespace-pre-line leading-relaxed">{profile.bio}</p>
            ) : (
              <p className="text-muted-foreground">{t("noBio")}</p>
            )}
          </Card>

          <Card className="grid gap-4">
            <h2 className="text-lg font-semibold">{t("skills", { count: profile.skills.length })}</h2>
            {byCategory.length ? (
              <div className="grid gap-4">
                {byCategory.map(([category, list]) => (
                  <div key={category} className="grid gap-2">
                    <h3 className="text-sm font-medium text-muted-foreground">{t.has(`categories.${category}`) ? t(`categories.${category}`) : category}</h3>
                    <ul className="flex flex-wrap gap-2">
                      {list.map((skill) => (
                        <li key={skill.id}>
                          <Badge className="bg-primary/10 text-primary">{skill.name}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground">{t("noSkills")}</p>
            )}
          </Card>

          <Card className="grid gap-4">
            <h2 className="text-lg font-semibold">{t("activity")}</h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat icon={<Target />} label={t("missions")} value={String(stats.missions)} />
              <Stat icon={<Clock />} label={t("hours")} value={String(stats.hours)} />
              <Stat icon={<Star />} label={t("rating")} value={stats.ratingCount ? `${stats.ratingAvg.toFixed(1)} / 5` : t("noRating")} muted={!stats.ratingCount} />
              <Stat icon={<ShieldCheck />} label={t("reliability")} value={`${Math.round(stats.reliability)} %`} />
            </dl>
          </Card>

          <LevelProgress stats={stats} />
        </div>
      </div>
    </div>
  );
}

function ContactRow({ icon, label, value, empty }: { icon: React.ReactNode; label: string; value: string; empty: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="mt-0.5 text-muted-foreground [&_svg]:size-5">{icon}</span>
      <div className="grid min-w-0 gap-0.5">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className={value ? "break-words font-medium" : "text-muted-foreground"}>{value || empty}</dd>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, muted = false }: { icon: React.ReactNode; label: string; value: string; muted?: boolean }) {
  return (
    <div className="grid gap-1 rounded-md bg-muted p-3">
      <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <span aria-hidden="true" className="[&_svg]:size-4">{icon}</span>
        {label}
      </dt>
      <dd className={muted ? "text-sm text-muted-foreground" : "text-lg font-semibold"}>{value}</dd>
    </div>
  );
}

/** What the agent still needs for the next level (same rules as the server, src/lib/career/levels.ts). */
function LevelProgress({ stats }: { stats: AgentProfileData["stats"] }) {
  const t = useTranslations("App.profile");
  const result = computeLevel(stats);
  const next = result.nextLevel;
  const format = (criterion: string, n: number) =>
    criterion === "ratingAvg" ? n.toFixed(1) : criterion === "reliability" ? `${Math.round(n)} %` : String(Math.round(n * 10) / 10);

  return (
    <Card className="grid gap-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <TrendingUp className="size-5 text-primary" aria-hidden="true" />
        {next && next !== "PROJECT_MANAGER" ? t("progress", { level: t(`levels.${next}`) }) : t(`levels.${result.level}`)}
      </h2>
      {!next || next === "PROJECT_MANAGER" ? (
        <p className="text-muted-foreground">{t("progressTop")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("progressLead")}</p>
          <ul className="grid gap-2">
            {[...result.missing, ...result.met].map(({ criterion, required, actual }) => {
              const done = actual >= required;
              return (
                <li key={criterion} className="flex items-center gap-3 rounded-md bg-muted px-3 py-2 text-sm">
                  {done ? <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" /> : <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                  <span className="flex-1">{t(`criteria.${criterion}`)}</span>
                  <span className={done ? "font-medium text-success" : "font-medium"}>
                    {done ? t("progressDone") : `${format(criterion, actual)} / ${format(criterion, required)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
