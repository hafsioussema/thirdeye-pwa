/**
 * Référentiel des 24 gouvernorats tunisiens et de leurs délégations/villes
 */

export interface GovernorateInfo {
  name: string;
  delegations: string[];
}

export const TUNISIA_REGIONS: GovernorateInfo[] = [
  {
    name: "Ariana",
    delegations: [
      "Ariana Ville",
      "La Soukra",
      "Raoued",
      "Kalâat el-Andalous",
      "Sidi Thabet",
      "Ettadhamen",
      "Mnihla",
    ],
  },
  {
    name: "Béja",
    delegations: [
      "Béja Nord",
      "Béja Sud",
      "Amdoun",
      "Nefza",
      "Téboursouk",
      "Tibar",
      "Testour",
      "Goubellat",
      "Medjez el-Bab",
    ],
  },
  {
    name: "Ben Arous",
    delegations: [
      "Ben Arous",
      "Bou Mhel el-Bassatine",
      "El Mourouj",
      "Ezzahra",
      "Fouchana",
      "Hammam Chott",
      "Hammam Lif",
      "Mohamedia",
      "Medina Jedida",
      "Mégrine",
      "Mornag",
      "Radès",
    ],
  },
  {
    name: "Bizerte",
    delegations: [
      "Bizerte Nord",
      "Bizerte Sud",
      "Sejnane",
      "Joumine",
      "Mateur",
      "Ghezala",
      "Menzel Bourguiba",
      "Tinja",
      "Utique",
      "Ghar El Melh",
      "Menzel Jemil",
      "Ras Jebel",
      "El Alia",
      "Zarzouna",
    ],
  },
  {
    name: "Gabès",
    delegations: [
      "Gabès Ville",
      "Gabès Ouest",
      "Gabès Sud",
      "Ghannouch",
      "Métouia",
      "Mareth",
      "El Hamma",
      "Matmata",
      "Nouvelle Matmata",
      "Menzel El Habib",
    ],
  },
  {
    name: "Gafsa",
    delegations: [
      "Gafsa Nord",
      "Gafsa Sud",
      "Sidi Aïch",
      "El Ksar",
      "Oum El Araies",
      "Redeyef",
      "Métlaoui",
      "Mdhilla",
      "El Guettar",
      "Belkhir",
      "Sened",
      "Sidi Boubaker",
    ],
  },
  {
    name: "Jendouba",
    delegations: [
      "Jendouba",
      "Jendouba Nord",
      "Boussalem",
      "Tabarka",
      "Aïn Draham",
      "Fernana",
      "Ghardimaou",
      "Oued Meliz",
      "Balta-Bou Aouane",
    ],
  },
  {
    name: "Kairouan",
    delegations: [
      "Kairouan Nord",
      "Kairouan Sud",
      "Chebika",
      "Sbikha",
      "Oueslatia",
      "Haffouz",
      "El Alâa",
      "Hadjeb El Ayoun",
      "Nasrallah",
      "Cherarda",
      "Bou Hajla",
      "Echrarda",
    ],
  },
  {
    name: "Kasserine",
    delegations: [
      "Kasserine Nord",
      "Kasserine Sud",
      "Sbeïtla",
      "Sbiba",
      "Thala",
      "Foussana",
      "Haïdra",
      "Hassi El Ferid",
      "Majel Bel Abbès",
      "El Ayoun",
      "Ezzouhour",
      "Jedelienne",
    ],
  },
  {
    name: "Kébili",
    delegations: [
      "Kébili Nord",
      "Kébili Sud",
      "Djemna",
      "Douz Nord",
      "Douz Sud",
      "El Golâa",
      "Souk Lahad",
      "Faouar",
      "Rjim Maâtoug",
    ],
  },
  {
    name: "Le Kef",
    delegations: [
      "Le Kef Est",
      "Le Kef Ouest",
      "Nebeur",
      "Touiref",
      "Sakiet Sidi Youssef",
      "Tajerouine",
      "Kalaat Senan",
      "Kalâat Khasba",
      "Jérissa",
      "El Ksour",
      "Dahmani",
      "Sers",
    ],
  },
  {
    name: "Mahdia",
    delegations: [
      "Mahdia",
      "Rejiche",
      "Bou Merdes",
      "Ouled Chamekh",
      "Chorbane",
      "Hebira",
      "Essouassi",
      "El Djem",
      "Chebba",
      "Melloulèche",
      "Sidi Alouane",
      "Ksour Essef",
    ],
  },
  {
    name: "Manouba",
    delegations: [
      "Manouba",
      "Den Den",
      "Douar Hicher",
      "Oued Ellil",
      "Mornaguia",
      "Borj El Amri",
      "Djedeida",
      "Tebourba",
      "El Batan",
    ],
  },
  {
    name: "Médenine",
    delegations: [
      "Médenine Nord",
      "Médenine Sud",
      "Beni Khedache",
      "Ben Guerdane",
      "Zarzis",
      "Djerba - Houmt Souk",
      "Djerba - Midoun",
      "Djerba - Ajim",
      "Sidi Makhlouf",
    ],
  },
  {
    name: "Monastir",
    delegations: [
      "Monastir",
      "Ksar Hellal",
      "Sahline",
      "Teboulba",
      "Moknine",
      "Bekalta",
      "Bembla",
      "Zéramdine",
      "Béni Hassen",
      "Jemmal",
      "Sayada-Lamta-Bou Hjar",
      "Ouardanine",
    ],
  },
  {
    name: "Nabeul",
    delegations: [
      "Nabeul",
      "Dar Chaâbane El Fehri",
      "Béni Khiar",
      "Korba",
      "Menzel Temime",
      "El Mida",
      "Kélibia",
      "Hammam Ghezèze",
      "Haouaria",
      "Takelsa",
      "Soliman",
      "Menzel Bouzelfa",
      "Béni Khalled",
      "Grombalia",
      "Bou Argoub",
      "Hammamet",
    ],
  },
  {
    name: "Sfax",
    delegations: [
      "Sfax Ville",
      "Sfax Ouest",
      "Sfax Sud",
      "Sakiet Eddaïer",
      "Sakiet Ezzit",
      "Thyna",
      "Agareb",
      "Djebeniana",
      "El Amra",
      "El Hencha",
      "Menzel Chaker",
      "Ghraiba",
      "Bir Ali Ben Khélifa",
      "Skhira",
      "Maharès",
      "Kerkennah",
    ],
  },
  {
    name: "Sidi Bouzid",
    delegations: [
      "Sidi Bouzid Ouest",
      "Sidi Bouzid Est",
      "Jilma",
      "Cebbala Ouled Asker",
      "Bir El Hafey",
      "Sidi Ali Ben Aoun",
      "Menzel Bouzaiane",
      "Meknassy",
      "Mezzouna",
      "Regueb",
      "Ouled Haffouz",
      "Souk Jedid",
    ],
  },
  {
    name: "Siliana",
    delegations: [
      "Siliana Nord",
      "Siliana Sud",
      "Bou Arada",
      "Gaâfour",
      "El Krib",
      "Bourouis",
      "Makthar",
      "Rouhia",
      "Kesra",
      "Bargou",
      "El Aroussa",
    ],
  },
  {
    name: "Sousse",
    delegations: [
      "Sousse Ville",
      "Sousse Medina",
      "Sousse Riadh",
      "Sousse Jawhara",
      "Kalâa Kebira",
      "Kalâa Seghira",
      "Akouda",
      "Hammam Sousse",
      "Enfidha",
      "Bouficha",
      "Kondar",
      "Sidi Bou Ali",
      "Sidi El Hani",
      "M'saken",
      "Hergla",
    ],
  },
  {
    name: "Tataouine",
    delegations: [
      "Tataouine Nord",
      "Tataouine Sud",
      "Smâr",
      "Bir Lahmar",
      "Ghomrassen",
      "Dehiba",
      "Remada",
    ],
  },
  {
    name: "Tozeur",
    delegations: [
      "Tozeur",
      "Degache",
      "Hamet Jerid",
      "Nafta",
      "Hazoua",
      "Tamaghza",
    ],
  },
  {
    name: "Tunis",
    delegations: [
      "Tunis",
      "Bab El Bhar",
      "Bab Souika",
      "Carthage",
      "Cité El Khadra",
      "Djebel Jelloud",
      "El Kabaria",
      "El Menzah",
      "El Omrane",
      "El Omrane Supérieur",
      "El Ouardia",
      "Ettahrir",
      "Ezzouhour",
      "Hraïria",
      "La Goulette",
      "La Marsa",
      "Le Bardo",
      "Le Kram",
      "Médina",
      "Séjoumi",
      "Sidi El Béchir",
      "Sidi Hassine",
    ],
  },
  {
    name: "Zaghouan",
    delegations: [
      "Zaghouan",
      "Zriba",
      "Bir Mcherga",
      "Nadhour",
      "El Fahs",
      "Saouaf",
    ],
  },
];

function normalizeStr(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const FOREIGN_REGIONS = [
  "dakar", "senegal", "abidjan", "paris", "france", "casablanca", "maroc",
  "alger", "algerie", "bamako", "mali", "conakry", "guinee", "lome", "togo",
  "cotonou", "benin", "ouagadougou", "yaounde", "cameroun", "douala",
  "kinshasa", "congo", "canada", "montreal", "quebec", "belgique", "bruxelles"
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Tente de retrouver le gouvernorat et la délégation correspondante
 * à partir d'une chaîne de ville extraite d'un CV ou saisie.
 * Renvoie null si la ville est hors de Tunisie ou non trouvée avec certitude.
 */
export function findRegionByCity(query?: string | null): { governorate: string; city: string } | null {
  if (!query || query.trim().length === 0) return null;

  const normQuery = normalizeStr(query);

  // 1. Rejet explicite des villes/pays étrangers connus (ex: Dakar, Sénégal)
  for (const foreign of FOREIGN_REGIONS) {
    const foreignRegex = new RegExp(`(^|[^a-z0-9])${escapeRegex(foreign)}([^a-z0-9]|$)`, "i");
    if (foreignRegex.test(normQuery)) {
      return null;
    }
  }

  // 2. Correspondance exacte avec le nom d'un gouvernorat
  for (const gov of TUNISIA_REGIONS) {
    if (normalizeStr(gov.name) === normQuery) {
      return { governorate: gov.name, city: gov.delegations[0] || gov.name };
    }
  }

  // 3. Correspondance exacte avec le nom d'une délégation
  for (const gov of TUNISIA_REGIONS) {
    for (const del of gov.delegations) {
      if (normalizeStr(del) === normQuery) {
        return { governorate: gov.name, city: del };
      }
    }
  }

  // 4. Recherche par mot entier (frontières strictes) pour les délégations
  for (const gov of TUNISIA_REGIONS) {
    for (const del of gov.delegations) {
      const normDel = normalizeStr(del);
      if (normDel.length >= 3) {
        const delRegex = new RegExp(`(^|[^a-z0-9])${escapeRegex(normDel)}([^a-z0-9]|$)`, "i");
        if (delRegex.test(normQuery)) {
          return { governorate: gov.name, city: del };
        }
      }
    }
  }

  // 5. Recherche par mot entier (frontières strictes) pour les gouvernorats
  for (const gov of TUNISIA_REGIONS) {
    const normGov = normalizeStr(gov.name);
    if (normGov.length >= 3) {
      const govRegex = new RegExp(`(^|[^a-z0-9])${escapeRegex(normGov)}([^a-z0-9]|$)`, "i");
      if (govRegex.test(normQuery)) {
        return { governorate: gov.name, city: gov.delegations[0] || gov.name };
      }
    }
  }

  return null;
}

export const TUNISIA_REGIONS_MAP: Record<string, string[]> = Object.fromEntries(
  TUNISIA_REGIONS.map((r) => [r.name, r.delegations])
);

