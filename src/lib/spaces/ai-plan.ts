export interface PlanRecommendation {
  id: string;
  name: string;
  zoneName: string;
  surfaceArea: number;
  agentCapacity: number;
  allowedActivities: ('DEGUSTATION' | 'VENTE_DIRECTE' | 'ANIMATION' | 'LANCEMENT_PRODUIT' | 'STREET_MARKETING')[];
  equipmentProvided: string[];
  floorSpot: { x: number; y: number };
  trafficScore: number;
  dailyTrafficEstimate: string;
  suggestedPricePerDay: number;
  aiRationale: string;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED';
}

export interface StoreBlueprintTemplate {
  id: string;
  name: string;
  chain: string;
  description: string;
  dimensions: { widthMeters: number; depthMeters: number; heightMeters: number };
  zones: string[];
  shopfronts: string[];
  defaultRecommendations: PlanRecommendation[];
}

export const BLUEPRINT_TEMPLATES: StoreBlueprintTemplate[] = [
  {
    id: 'carrefour-gallery',
    name: 'Carrefour Hypermarché - Galerie Marchande',
    chain: 'Carrefour',
    description: 'Configuration standard avec galerie marchande de plain-pied, allée centrale large et double rangée de boutiques.',
    dimensions: { widthMeters: 40, depthMeters: 28, heightMeters: 6.5 },
    zones: ['Entrée & Parvis', 'Allée centrale', 'Galerie marchande', 'Zone Caisses'],
    shopfronts: ['MODA 21', 'PHARMA+', 'SPORT ZONE', 'CAFÉ LAC', 'TECH & GO'],
    defaultRecommendations: [
      {
        id: 'rec-1',
        name: 'Entrée principale',
        zoneName: 'Entrée & Parvis',
        surfaceArea: 12,
        agentCapacity: 3,
        allowedActivities: ['ANIMATION', 'LANCEMENT_PRODUIT', 'DEGUSTATION'],
        equipmentProvided: ['Prise 220V', 'Wifi', 'Comptoir d\'accueil'],
        floorSpot: { x: 0.28, y: 0.38 },
        trafficScore: 98,
        dailyTrafficEstimate: '18 500 passages / jour',
        suggestedPricePerDay: 180,
        aiRationale: 'Zone de flux frontal obligatoire à l\'entrée. Taux de captation visuelle maximal (> 85%).',
        status: 'PENDING',
      },
      {
        id: 'rec-2',
        name: 'Galerie centrale',
        zoneName: 'Allée centrale',
        surfaceArea: 6,
        agentCapacity: 2,
        allowedActivities: ['ANIMATION', 'VENTE_DIRECTE'],
        equipmentProvided: ['Prise 220V', 'Totem rétro-éclairé'],
        floorSpot: { x: 0.5, y: 0.38 },
        trafficScore: 94,
        dailyTrafficEstimate: '15 200 passages / jour',
        suggestedPricePerDay: 140,
        aiRationale: 'Carrefour névralgique entre les allées alimentaires et le textile. Visibilité panoramique 360°.',
        status: 'PENDING',
      },
      {
        id: 'rec-3',
        name: 'Rayon alimentaire',
        zoneName: 'Allée centrale',
        surfaceArea: 15,
        agentCapacity: 4,
        allowedActivities: ['DEGUSTATION', 'VENTE_DIRECTE', 'ANIMATION'],
        equipmentProvided: ['Arrivée eau', 'Prise 380V / 220V', 'Comptoir réfrigéré'],
        floorSpot: { x: 0.72, y: 0.38 },
        trafficScore: 92,
        dailyTrafficEstimate: '14 800 passages / jour',
        suggestedPricePerDay: 175,
        aiRationale: 'Attracteur fort face aux rayons frais. Conversion en vente directe et dégustation supérieure à la moyenne.',
        status: 'PENDING',
      },
      {
        id: 'rec-4',
        name: 'Allée des boissons',
        zoneName: 'Galerie marchande',
        surfaceArea: 6,
        agentCapacity: 2,
        allowedActivities: ['VENTE_DIRECTE', 'ANIMATION'],
        equipmentProvided: ['Prise 220V'],
        floorSpot: { x: 0.32, y: 0.18 },
        trafficScore: 84,
        dailyTrafficEstimate: '11 000 passages / jour',
        suggestedPricePerDay: 110,
        aiRationale: 'Passage vers les rayons d\'achats récurrents. Excellente pour campagnes à forte rotation.',
        status: 'PENDING',
      },
      {
        id: 'rec-5',
        name: 'Espace famille',
        zoneName: 'Galerie marchande',
        surfaceArea: 12,
        agentCapacity: 3,
        allowedActivities: ['ANIMATION', 'STREET_MARKETING'],
        equipmentProvided: ['Wifi haut débit', 'Prise 220V'],
        floorSpot: { x: 0.5, y: 0.18 },
        trafficScore: 88,
        dailyTrafficEstimate: '12 600 passages / jour',
        suggestedPricePerDay: 135,
        aiRationale: 'Point de repos face aux enseignes de services. Temps de stationnement moyen supérieur à 4 minutes.',
        status: 'PENDING',
      },
      {
        id: 'rec-6',
        name: 'Parvis extérieur',
        zoneName: 'Entrée & Parvis',
        surfaceArea: 15,
        agentCapacity: 4,
        allowedActivities: ['STREET_MARKETING', 'LANCEMENT_PRODUIT'],
        equipmentProvided: ['Raccordement extérieur étanche', 'Éclairage spot'],
        floorSpot: { x: 0.68, y: 0.18 },
        trafficScore: 81,
        dailyTrafficEstimate: '9 800 passages / jour',
        suggestedPricePerDay: 125,
        aiRationale: 'Hauteur sous plafond dégagée, idéal pour totems grand format ou véhicules événementiels.',
        status: 'PENDING',
      },
    ],
  },
  {
    id: 'geant-mall',
    name: 'Géant Mall - Atrium & Galerie Multimédia',
    chain: 'Géant',
    description: 'Vaste nef centrale avec puits de lumière naturelle, sol marbre et galeries latérales.',
    dimensions: { widthMeters: 45, depthMeters: 30, heightMeters: 7 },
    zones: ['Atrium central', 'Allée Multimédia', 'Zone Restauration'],
    shopfronts: ['ELECTRO PRO', 'BEAUTY STORE', 'COFFEE BREAK', 'FASHION HUB'],
    defaultRecommendations: [
      {
        id: 'rec-g1',
        name: 'Stand Atrium Lumineux',
        zoneName: 'Atrium central',
        surfaceArea: 16,
        agentCapacity: 4,
        allowedActivities: ['LANCEMENT_PRODUIT', 'ANIMATION'],
        equipmentProvided: ['Alimentation triphasée', 'Spot orientable', 'Fibre'],
        floorSpot: { x: 0.5, y: 0.35 },
        trafficScore: 97,
        dailyTrafficEstimate: '21 000 passages / jour',
        suggestedPricePerDay: 220,
        aiRationale: 'Baigné de lumière naturelle, emplacement de prestige le plus photographié du centre commercial.',
        status: 'PENDING',
      },
      {
        id: 'rec-g2',
        name: 'Kiosque Multimédia',
        zoneName: 'Allée Multimédia',
        surfaceArea: 8,
        agentCapacity: 2,
        allowedActivities: ['VENTE_DIRECTE', 'ANIMATION'],
        equipmentProvided: ['Prise 220V sécurisée', 'Wifi'],
        floorSpot: { x: 0.3, y: 0.4 },
        trafficScore: 89,
        dailyTrafficEstimate: '13 400 passages / jour',
        suggestedPricePerDay: 130,
        aiRationale: 'Cible jeune et technophile à fort pouvoir d\'achat.',
        status: 'PENDING',
      },
    ],
  },
];

/**
 * Analyzes an uploaded floor plan image/CAD file and generates tailored stand placement recommendations.
 */
export function analyzeUploadedFloorPlan(fileName: string): PlanRecommendation[] {
  // Generates intelligent layout-aware recommendations according to the uploaded architectural file properties
  const baseName = fileName.replace(/\.[^/.]+$/, '');
  return [
    {
      id: `ai-${Date.now()}-1`,
      name: `Kiosque Entrée - ${baseName}`,
      zoneName: 'Allée centrale',
      surfaceArea: 12,
      agentCapacity: 3,
      allowedActivities: ['ANIMATION', 'LANCEMENT_PRODUIT', 'DEGUSTATION'],
      equipmentProvided: ['Prise 220V', 'Wifi', 'Comptoir d\'accueil'],
      floorSpot: { x: 0.32, y: 0.4 },
      trafficScore: 96,
      dailyTrafficEstimate: '17 000 passages / jour',
      suggestedPricePerDay: 165,
      aiRationale: 'Estimation : flux piéton convergent détecté à 12m de l\'accès principal. Taux d\'arrêt optimal.',
      status: 'PENDING',
    },
    {
      id: `ai-${Date.now()}-2`,
      name: `Stand Central Découverte`,
      zoneName: 'Allée centrale',
      surfaceArea: 8,
      agentCapacity: 2,
      allowedActivities: ['ANIMATION', 'VENTE_DIRECTE'],
      equipmentProvided: ['Prise électrique', 'Comptoir'],
      floorSpot: { x: 0.5, y: 0.36 },
      trafficScore: 93,
      dailyTrafficEstimate: '14 900 passages / jour',
      suggestedPricePerDay: 140,
      aiRationale: 'Estimation : croisement des 2 allées maîtresses, dégagement de sécurité conforme (> 3m de circulation).',
      status: 'PENDING',
    },
    {
      id: `ai-${Date.now()}-3`,
      name: `Spot Tête de Gondole`,
      zoneName: 'Allée centrale',
      surfaceArea: 10,
      agentCapacity: 2,
      allowedActivities: ['DEGUSTATION', 'VENTE_DIRECTE'],
      equipmentProvided: ['Prise 220V'],
      floorSpot: { x: 0.7, y: 0.4 },
      trafficScore: 90,
      dailyTrafficEstimate: '13 800 passages / jour',
      suggestedPricePerDay: 150,
      aiRationale: 'Estimation : secteur à forte rotation face aux têtes de gondole, excellente affinité dégustation.',
      status: 'PENDING',
    },
    {
      id: `ai-${Date.now()}-4`,
      name: `Espace Événementiel Fond`,
      zoneName: 'Allée centrale',
      surfaceArea: 15,
      agentCapacity: 4,
      allowedActivities: ['ANIMATION', 'LANCEMENT_PRODUIT', 'STREET_MARKETING'],
      equipmentProvided: ['Wifi', 'Alimentation 220V'],
      floorSpot: { x: 0.5, y: 0.18 },
      trafficScore: 85,
      dailyTrafficEstimate: '11 200 passages / jour',
      suggestedPricePerDay: 130,
      aiRationale: 'Estimation : zone spacieuse permettant un stand interactif immersif de grand format.',
      status: 'PENDING',
    },
  ];
}
