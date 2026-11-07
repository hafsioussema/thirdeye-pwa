// The Project Manager's offline copy: today's missions and the team, kept on the phone at each visit online so the
// essentials (who works where, who checked in, phone numbers) stay readable without a network. Read-only; removed at
// logout. Pure (no browser or server imports).

export type TeamCopy = {
  at: string;
  name: string;
  day: string;
  today: { name: string; phone: string | null; store: string | null; place: string | null; shift: string; presence: string; time: string | null; lateMin: number }[];
  team: { name: string; phone: string | null; store: string | null; place: string | null; from: string; to: string; status: string }[];
};

export const TEAM_COPY_KEY = 'teams.offline.copy';

export function parseCopy(raw: string | null | undefined): TeamCopy | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<TeamCopy> | null;
    if (!v || typeof v.at !== 'string' || typeof v.day !== 'string' || !Array.isArray(v.today) || !Array.isArray(v.team)) return null;
    return { at: v.at, name: v.name ?? '', day: v.day, today: v.today, team: v.team };
  } catch {
    return null;
  }
}
