// Shared by the server and client components: no imports here.

/**
 * The 24 governorates of Tunisia, the zones a marketing strategy targets. `cities` are the main towns of each one, used
 * to place the marketplace's stores (they only carry a city) in a governorate; names are compared without accents or
 * case (see governorateOf). `coastal` and `tourism` are what the AI is told about the zone, nothing more.
 */
export const GOVERNORATES = [
  { id: 'tunis', label: 'Tunis', region: 'Grand Tunis', coastal: true, tourism: false, cities: ['tunis', 'la marsa', 'le bardo', 'bardo', 'carthage', 'la goulette', 'el menzah', 'menzah', 'les berges du lac', 'lac', 'el omrane', 'sidi bou said'] },
  { id: 'ariana', label: 'Ariana', region: 'Grand Tunis', coastal: true, tourism: false, cities: ['ariana', 'la soukra', 'soukra', 'raoued', 'ennasr', 'mnihla', 'kalaat el andalous', 'sidi thabet'] },
  { id: 'ben_arous', label: 'Ben Arous', region: 'Grand Tunis', coastal: true, tourism: false, cities: ['ben arous', 'ezzahra', 'rades', 'hammam lif', 'megrine', 'el mourouj', 'mourouj', 'fouchana', 'mohamedia', 'hammam chott', 'bou mhel'] },
  { id: 'manouba', label: 'La Manouba', region: 'Grand Tunis', coastal: false, tourism: false, cities: ['manouba', 'la manouba', 'den den', 'douar hicher', 'oued ellil', 'tebourba', 'mornaguia'] },
  { id: 'nabeul', label: 'Nabeul', region: 'Nord-Est', coastal: true, tourism: true, cities: ['nabeul', 'hammamet', 'yasmine hammamet', 'kelibia', 'korba', 'grombalia', 'menzel temime', 'dar chaabane', 'beni khiar', 'soliman'] },
  { id: 'zaghouan', label: 'Zaghouan', region: 'Nord-Est', coastal: false, tourism: false, cities: ['zaghouan', 'el fahs', 'bir mcherga'] },
  { id: 'bizerte', label: 'Bizerte', region: 'Nord-Est', coastal: true, tourism: true, cities: ['bizerte', 'menzel bourguiba', 'mateur', 'ras jebel', 'menzel jemil'] },
  { id: 'beja', label: 'Béja', region: 'Nord-Ouest', coastal: false, tourism: false, cities: ['beja', 'medjez el bab', 'testour', 'nefza'] },
  { id: 'jendouba', label: 'Jendouba', region: 'Nord-Ouest', coastal: true, tourism: true, cities: ['jendouba', 'tabarka', 'ain draham', 'bou salem'] },
  { id: 'kef', label: 'Le Kef', region: 'Nord-Ouest', coastal: false, tourism: false, cities: ['le kef', 'kef', 'el kef', 'dahmani', 'tajerouine'] },
  { id: 'siliana', label: 'Siliana', region: 'Nord-Ouest', coastal: false, tourism: false, cities: ['siliana', 'makthar', 'gaafour', 'bou arada'] },
  { id: 'sousse', label: 'Sousse', region: 'Centre-Est', coastal: true, tourism: true, cities: ['sousse', 'msaken', 'hammam sousse', 'akouda', 'kalaa kebira', 'kalaa sghira', 'enfidha', 'port el kantaoui', 'sahloul'] },
  { id: 'monastir', label: 'Monastir', region: 'Centre-Est', coastal: true, tourism: true, cities: ['monastir', 'ksar hellal', 'moknine', 'jemmal', 'sahline', 'skanes', 'teboulba', 'ksibet el mediouni'] },
  { id: 'mahdia', label: 'Mahdia', region: 'Centre-Est', coastal: true, tourism: true, cities: ['mahdia', 'ksour essef', 'el jem', 'chebba'] },
  { id: 'sfax', label: 'Sfax', region: 'Centre-Est', coastal: true, tourism: false, cities: ['sfax', 'sakiet ezzit', 'sakiet eddaier', 'thyna', 'el ain', 'mahres', 'agareb'] },
  { id: 'kairouan', label: 'Kairouan', region: 'Centre-Ouest', coastal: false, tourism: true, cities: ['kairouan', 'haffouz', 'sbikha', 'bouhajla'] },
  { id: 'kasserine', label: 'Kasserine', region: 'Centre-Ouest', coastal: false, tourism: false, cities: ['kasserine', 'sbeitla', 'feriana', 'thala'] },
  { id: 'sidi_bouzid', label: 'Sidi Bouzid', region: 'Centre-Ouest', coastal: false, tourism: false, cities: ['sidi bouzid', 'regueb', 'meknassy', 'jelma'] },
  { id: 'gabes', label: 'Gabès', region: 'Sud-Est', coastal: true, tourism: false, cities: ['gabes', 'el hamma', 'mareth', 'matmata'] },
  { id: 'medenine', label: 'Médenine', region: 'Sud-Est', coastal: true, tourism: true, cities: ['medenine', 'djerba', 'houmt souk', 'midoun', 'zarzis', 'ben gardane'] },
  { id: 'tataouine', label: 'Tataouine', region: 'Sud-Est', coastal: false, tourism: false, cities: ['tataouine', 'ghomrassen'] },
  { id: 'gafsa', label: 'Gafsa', region: 'Sud-Ouest', coastal: false, tourism: false, cities: ['gafsa', 'metlaoui', 'redeyef', 'el ksar'] },
  { id: 'tozeur', label: 'Tozeur', region: 'Sud-Ouest', coastal: false, tourism: true, cities: ['tozeur', 'nefta', 'degache'] },
  { id: 'kebili', label: 'Kébili', region: 'Sud-Ouest', coastal: false, tourism: true, cities: ['kebili', 'douz', 'souk lahad'] },
] as const;

export type Governorate = (typeof GOVERNORATES)[number];
export type GovernorateId = Governorate['id'];
export const GOVERNORATE_IDS = GOVERNORATES.map((g) => g.id) as [GovernorateId, ...GovernorateId[]];

const byId = new Map<string, Governorate>(GOVERNORATES.map((g) => [g.id, g]));
export const governorate = (id: string): Governorate | undefined => byId.get(id);
export const governorateLabel = (id: string) => byId.get(id)?.label ?? id;

/** "Béja", "BEJA" and "  béja " are the same place. */
export const placeKey = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

/**
 * The governorate a city is in, or null when it is none we know. A store's city may be written in full ("Hammamet
 * Nord", "Sousse Sahloul"), so a known town at the start of it is enough; the longest match wins ("menzel bourguiba"
 * before any shorter name).
 */
export function governorateOf(city: string): GovernorateId | null {
  const key = placeKey(city);
  if (!key) return null;
  let best: { id: GovernorateId; length: number } | null = null;
  for (const g of GOVERNORATES) {
    for (const c of [placeKey(g.label), ...g.cities]) {
      if ((key === c || key.startsWith(`${c} `)) && (!best || c.length > best.length)) best = { id: g.id, length: c.length };
    }
  }
  return best?.id ?? null;
}
