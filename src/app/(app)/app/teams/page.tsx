import { Users } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { AddPromoterDialog } from "@/components/teams/add-promoter-dialog";
import { MemberCard } from "@/components/teams/member-card";
import { TeamTabs } from "@/components/teams/team-tabs";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";
import { connectDb } from "@/lib/db";
import { dayString, today } from "@/lib/teams/days";
import type { TeamMember } from "@/lib/teams/schemas";
import { listStores } from "@/lib/stores/service";
import { knownStores } from "@/lib/teams/map";
import { listMyTeam } from "@/lib/teams/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "My team" };

// The Project Manager area is English: the app layout provides the English catalogue and `lang="en"` (src/i18n/locale.ts).
export default async function Page() {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/teams" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams" });
  await connectDb();
  const [members, catalog] = await Promise.all([listMyTeam(user), listStores(user)]); // read straight from the services, no API round trip

  const active = members.filter((m) => m.status === "active");
  const planned = members.filter((m) => m.status === "planned");
  const past = members.filter((m) => m.status === "finished" || m.status === "ended").reverse(); // most recent first
  const people = new Set([...active, ...planned].map((m) => m.promoter.id)).size;
  const sections = [
    { key: "active", list: active },
    { key: "planned", list: planned },
    { key: "past", list: past },
  ] as const;

  return (
    <div className="grid max-w-6xl gap-6">
      <div className="grid gap-4">
        <PageHeader className="mb-0" title={t("title")} lead={t("lead")} action={<AddPromoterDialog today={dayString(today())} stores={knownStores(members, catalog)} />} />
        <TeamTabs current="team" labels={{ label: t("tabs.label"), team: t("tabs.team"), week: t("tabs.week"), briefs: t("tabs.briefs"), hours: t("tabs.hours") }} />
      </div>

      <section aria-label={t("summary.label")}>
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: t("summary.onDuty"), value: active.length },
            { label: t("summary.upcoming"), value: planned.length },
            { label: t("summary.people"), value: people },
          ].map((k) => (
            <Card key={k.label} className="grid content-between gap-1 p-3 sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">{k.label}</dt>
              <dd className="tabular text-2xl font-bold sm:text-3xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
      </section>

      {members.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><Users className="size-6" aria-hidden="true" /></span>
          <h2 className="text-xl font-semibold">{t("empty.title")}</h2>
          <p className="max-w-[48ch] text-muted-foreground">{t("empty.text")}</p>
        </div>
      ) : (
        sections.map(({ key, list }) => list.length > 0 && <Section key={key} title={t(`sections.${key}`)} members={list} day={dayString(today())} />)
      )}
    </div>
  );
}

function Section({ title, members, day }: { title: string; members: TeamMember[]; day: string }) {
  const id = `team-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="flex items-baseline gap-2 text-lg font-semibold">
        {title}<span className="tabular text-sm font-medium text-muted-foreground">{members.length}</span>
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {members.map((m) => <li key={m.id}><MemberCard member={m} today={day} /></li>)}
      </ul>
    </section>
  );
}
