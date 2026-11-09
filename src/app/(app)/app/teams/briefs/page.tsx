import { CheckCheck, Clock, MessageSquareReply, Store, User, Users } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BriefComposer } from "@/components/teams/brief-composer";
import { TeamTabs } from "@/components/teams/team-tabs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { storeTime } from "@/lib/teams/attendance";
import { listBriefs } from "@/lib/teams/briefs";
import { listMyTeam } from "@/lib/teams/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Briefs" };

const when = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Tunis" });

/**
 * Briefs: the PM writes to their whole team, the promoters of a store or one promoter, and sees, brief by brief, who
 * read it and what they answered. The promoters read and answer on their Missions page.
 */
export default async function Page() {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/teams/briefs" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams" });
  await connectDb();
  const [briefs, team] = await Promise.all([listBriefs(user), listMyTeam(user)]);
  // Who can receive one now: promoters with a current assignment, and their stores (key as the Team map's).
  const current = team.filter((m) => m.status === "active" || m.status === "planned");
  const promoters = [...new Map(current.map((m) => [m.promoter.id, { id: m.promoter.id, name: m.promoter.name }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const stores = [
    ...current
      .filter((m) => m.storeName && m.location)
      .reduce((map, m) => {
        const key = `${m.storeName}|${m.location!.lat}|${m.location!.lng}`;
        const s = map.get(key) ?? { key, name: m.storeName!, ids: new Set<string>() };
        s.ids.add(m.promoter.id);
        return map.set(key, s);
      }, new Map<string, { key: string; name: string; ids: Set<string> }>())
      .values(),
  ].map((s) => ({ key: s.key, name: s.name, count: s.ids.size })).sort((a, b) => a.name.localeCompare(b.name));
  const TargetIcon = { team: Users, store: Store, promoter: User } as const;

  return (
    <div className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="grid gap-4">
        <div className="grid gap-1">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("briefs.title")}</h1>
          <p className="max-w-[60ch] text-muted-foreground">{t("briefs.lead")}</p>
        </div>
        <TeamTabs current="briefs" labels={{ label: t("tabs.label"), team: t("tabs.team"), week: t("tabs.week"), briefs: t("tabs.briefs"), hours: t("tabs.hours") }} />
      </div>

      <BriefComposer stores={stores} promoters={promoters} />

      <section aria-labelledby="briefs-sent" className="grid gap-3">
        <h2 id="briefs-sent" className="text-lg font-semibold">{t("briefs.sentTitle")}</h2>
        {briefs.length === 0 && <p className="text-muted-foreground">{t("briefs.none")}</p>}
        <ul className="grid gap-3">
          {briefs.map((b) => {
            const read = b.recipients.filter((r) => r.readAt).length;
            const Icon = TargetIcon[b.target];
            return (
              <li key={b.id}>
                <Card className="grid gap-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {b.target === "team" ? t("briefs.toTeamShort") : b.target === "store" ? b.storeName : b.recipients[0]?.name}
                      <span>· {when.format(new Date(b.sentAt))} {storeTime(b.sentAt)}</span>
                    </p>
                    <Badge tone={read === b.recipients.length ? "success" : "neutral"} icon={read === b.recipients.length ? <CheckCheck /> : <Clock />}>
                      {t("briefs.readBy", { read, count: b.recipients.length })}
                    </Badge>
                  </div>
                  <p className="whitespace-pre-line">{b.text}</p>
                  <ul className="grid gap-1.5 border-t border-border pt-3 text-sm">
                    {b.recipients.map((r) => (
                      <li key={r.id} className="grid gap-0.5">
                        <span className="flex flex-wrap items-center gap-x-2">
                          <span className="font-medium">{r.name}</span>
                          <span className={r.readAt ? "text-success" : "text-muted-foreground"}>{r.readAt ? t("briefs.readAt", { time: storeTime(r.readAt) }) : t("briefs.notRead")}</span>
                        </span>
                        {r.reply && <span className="flex items-start gap-1.5 rounded-md bg-muted px-2 py-1"><MessageSquareReply className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />&ldquo;{r.reply}&rdquo;</span>}
                      </li>
                    ))}
                  </ul>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
