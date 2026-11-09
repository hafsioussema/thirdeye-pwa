// Shared by the server and client components: no imports here.

/**
 * What moves shoppers in Tunisia, as the strategy planner knows it without the internet: religious feasts (lunar, so
 * their days are an estimate: `approximate`, they may move by a day or two once the moon is seen), national days,
 * sales periods and seasons. Days are "YYYY-MM-DD", both included. The AI picks campaign dates around these; the app
 * only keeps an event id it finds here.
 */
export type TunisiaEvent = {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  /** What it means for a field campaign in a hypermarket. */
  impact: string;
  /** Lunar feast: the days may move by one or two. */
  approximate: boolean;
  /** Only these governorates (seasons on the coast, harvests); all of them when absent. */
  governorates?: readonly string[];
};

type Lunar = { ramadan: [string, string]; aidFitr: [string, string]; aidAdha: [string, string]; rasElAm: string; mouled: string };

/** Estimated from the astronomical calendar; the Mufti announces the real days. */
const LUNAR: Record<number, Lunar> = {
  2026: { ramadan: ['2026-02-18', '2026-03-19'], aidFitr: ['2026-03-20', '2026-03-22'], aidAdha: ['2026-05-27', '2026-05-29'], rasElAm: '2026-06-16', mouled: '2026-08-25' },
  2027: { ramadan: ['2027-02-08', '2027-03-09'], aidFitr: ['2027-03-10', '2027-03-12'], aidAdha: ['2027-05-16', '2027-05-18'], rasElAm: '2027-06-06', mouled: '2027-08-15' },
  2028: { ramadan: ['2028-01-28', '2028-02-25'], aidFitr: ['2028-02-26', '2028-02-28'], aidAdha: ['2028-05-05', '2028-05-07'], rasElAm: '2028-05-25', mouled: '2028-08-03' },
};

const COAST = ['nabeul', 'bizerte', 'jendouba', 'sousse', 'monastir', 'mahdia', 'medenine', 'sfax', 'gabes', 'tunis', 'ariana', 'ben_arous'];
const DAY_MS = 86_400_000;
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

function eventsOf(year: number): TunisiaEvent[] {
  const y = (md: string) => `${year}-${md}`;
  const fixed: TunisiaEvent[] = [
    { id: `${year}-nouvel-an`, label: 'Fêtes de fin d\'année et Nouvel An', startsAt: y('01-01'), endsAt: y('01-01'), impact: 'Fin des achats de fêtes, chocolats, gâteaux, boissons', approximate: false },
    { id: `${year}-soldes-hiver`, label: 'Soldes d\'hiver', startsAt: y('02-01'), endsAt: y('03-14'), impact: 'Forte affluence dans les galeries marchandes', approximate: false },
    { id: `${year}-saint-valentin`, label: 'Saint-Valentin', startsAt: y('02-10'), endsAt: y('02-14'), impact: 'Confiserie, beauté, cadeaux', approximate: false },
    { id: `${year}-independance`, label: 'Fête de l\'Indépendance', startsAt: y('03-20'), endsAt: y('03-20'), impact: 'Jour férié, sorties en famille', approximate: false },
    { id: `${year}-vacances-printemps`, label: 'Vacances de printemps', startsAt: y('03-22'), endsAt: y('03-31'), impact: 'Enfants à la maison, sorties en famille en grande surface', approximate: true },
    { id: `${year}-fete-meres`, label: 'Fête des mères', startsAt: y('05-24'), endsAt: y('05-31'), impact: 'Beauté, électroménager, cadeaux', approximate: true },
    { id: `${year}-examens`, label: 'Période du bac et des examens', startsAt: y('06-01'), endsAt: y('06-20'), impact: 'Familles moins disponibles, snacks et boissons énergisantes', approximate: true },
    { id: `${year}-ete-cote`, label: 'Saison estivale sur la côte', startsAt: y('07-01'), endsAt: y('08-31'), impact: 'Touristes et Tunisiens résidant à l\'étranger, boissons, glaces, solaires, forte affluence', approximate: false, governorates: COAST },
    { id: `${year}-mre`, label: 'Retour des Tunisiens résidant à l\'étranger', startsAt: y('07-10'), endsAt: y('08-25'), impact: 'Pouvoir d\'achat élevé, mariages, cadeaux, électroménager', approximate: true },
    { id: `${year}-mariages`, label: 'Saison des mariages', startsAt: y('06-20'), endsAt: y('09-10'), impact: 'Électroménager, textile, pâtisserie, boissons', approximate: true },
    { id: `${year}-republique`, label: 'Fête de la République', startsAt: y('07-25'), endsAt: y('07-25'), impact: 'Jour férié', approximate: false },
    { id: `${year}-soldes-ete`, label: 'Soldes d\'été', startsAt: y('08-01'), endsAt: y('09-14'), impact: 'Forte affluence dans les galeries marchandes', approximate: false },
    { id: `${year}-fete-femme`, label: 'Fête de la Femme', startsAt: y('08-13'), endsAt: y('08-13'), impact: 'Beauté, hygiène, offres dédiées aux femmes', approximate: false },
    { id: `${year}-rentree`, label: 'Rentrée scolaire', startsAt: y('09-01'), endsAt: y('09-20'), impact: 'Fournitures, goûters, petit déjeuner, textile enfant, fort budget des familles', approximate: true },
    { id: `${year}-dattes`, label: 'Récolte des dattes', startsAt: y('10-01'), endsAt: y('11-30'), impact: 'Produits du terroir, saison touristique du désert', approximate: false, governorates: ['tozeur', 'kebili', 'gabes'] },
    { id: `${year}-evacuation`, label: 'Fête de l\'Évacuation', startsAt: y('10-15'), endsAt: y('10-15'), impact: 'Jour férié', approximate: false },
    { id: `${year}-olives`, label: 'Récolte des olives', startsAt: y('11-15'), endsAt: y('12-31'), impact: 'Revenus agricoles en hausse dans le centre et le Sahel', approximate: false, governorates: ['sfax', 'sousse', 'monastir', 'mahdia', 'kairouan', 'sidi_bouzid'] },
    { id: `${year}-black-friday`, label: 'Black Friday', startsAt: y('11-20'), endsAt: y('11-30'), impact: 'Promotions électroménager et high-tech', approximate: true },
    { id: `${year}-fin-annee`, label: 'Vacances d\'hiver et fêtes de fin d\'année', startsAt: y('12-15'), endsAt: y('12-31'), impact: 'Chocolats, confiserie, boissons, sorties en famille', approximate: true },
  ];
  const l = LUNAR[year];
  if (!l) return fixed;
  return [
    ...fixed,
    { id: `${year}-avant-ramadan`, label: 'Avant le Ramadan (courses du mois)', startsAt: shift(l.ramadan[0], -10), endsAt: shift(l.ramadan[0], -1), impact: 'Gros paniers : épicerie, produits laitiers, dattes, boissons', approximate: true },
    { id: `${year}-ramadan`, label: 'Ramadan', startsAt: l.ramadan[0], endsAt: l.ramadan[1], impact: 'Courses le soir après la rupture du jeûne, dégustations en fin de journée seulement, pâtisserie, boissons', approximate: true },
    { id: `${year}-aid-fitr`, label: 'Aïd el-Fitr', startsAt: shift(l.aidFitr[0], -7), endsAt: l.aidFitr[1], impact: 'Pâtisserie, textile enfant, cadeaux, très forte affluence la dernière semaine', approximate: true },
    { id: `${year}-aid-adha`, label: 'Aïd el-Idha', startsAt: shift(l.aidAdha[0], -7), endsAt: l.aidAdha[1], impact: 'Épices, charbon, électroménager de cuisine, forte affluence', approximate: true },
    { id: `${year}-ras-el-am`, label: 'Ras el Am el Hijri', startsAt: l.rasElAm, endsAt: l.rasElAm, impact: 'Jour férié', approximate: true },
    { id: `${year}-mouled`, label: 'Mouled', startsAt: shift(l.mouled, -5), endsAt: l.mouled, impact: 'Assidat zgougou : fruits secs, crème, pâtisserie', approximate: true },
  ];
}

/** The events that touch [from, to] (days included), in date order; with `governorates`, only those that concern them. */
export function tunisiaEvents(from: string, to: string, governorates?: readonly string[]): TunisiaEvent[] {
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  const all: TunisiaEvent[] = [];
  for (let year = first; year <= last; year++) all.push(...eventsOf(year));
  return all
    .filter((e) => e.endsAt >= from && e.startsAt <= to)
    .filter((e) => !governorates || !e.governorates || e.governorates.some((g) => governorates.includes(g)))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
}
