import { CareerLevelKey, CAREER_LEVEL_ORDER } from '@/lib/career/levels';

/**
 * Seuil de distance maximum en km pour le critère de proximité.
 */
export const MAX_PROXIMITY_KM = 25;

/**
 * Version des règles de matching. Incrémentée quand les poids ou critères changent.
 */
export const MATCHING_RULES_VERSION = 1;

/**
 * Poids des critères de scoring (somme = 1.00)
 */
export const SCORING_WEIGHTS = {
  skills: 0.30, // 30% - Couverture des compétences requises
  rating: 0.25, // 25% - Note moyenne
  reliability: 0.20, // 20% - Fiabilité (présence, ponctualité, incidents)
  experience: 0.15, // 15% - Expérience générale (missions, heures)
  brandExperience: 0.05, // 5% - Expérience avec la marque de la campagne
  proximity: 0.05, // 5% - Proximité géographique
} as const;

type Offer = {
  targetRole: string;
  requiredSkills: string[];
  minLevel: CareerLevelKey;
  startDate: Date;
  endDate: Date;
  schedule?: { days: string[] };
  location?: { coordinates: [number, number] };
  campaignBrand?: string;
};

type Profile = {
  userId: string;
  role: string;
  careerLevel: CareerLevelKey;
  skills: string[];
  availability?: { days: string[] };
  location?: { coordinates: [number, number] };
  stats: {
    missions: number;
    hours: number;
    brands: string[];
    ratingAvg: number;
    ratingCount: number;
    reliability: number;
  };
};

type HardFilterResult = {
  passed: boolean;
  reasons: string[];
};

type ScoreContribution = {
  criterion: string;
  weight: number;
  value: number;
  contribution: number;
};

type ScoreResult = {
  total: number;
  breakdown: ScoreContribution[];
};

/**
 * Filtres durs (hard filters) : conditions obligatoires pour être éligible.
 * Retourne { passed: true, reasons: [] } si tous les filtres passent.
 */
export function hardFilters(offer: Offer, profile: Profile): HardFilterResult {
  const reasons: string[] = [];

  // 1. Le rôle du candidat doit correspondre au rôle cible de l'offre
  if (profile.role !== offer.targetRole) {
    reasons.push('role_mismatch');
  }

  // 2. Le palier de carrière doit être >= au palier minimum de l'offre
  const profileLevelIndex = CAREER_LEVEL_ORDER.indexOf(profile.careerLevel);
  const offerMinLevelIndex = CAREER_LEVEL_ORDER.indexOf(offer.minLevel);
  if (profileLevelIndex < offerMinLevelIndex) {
    reasons.push('level_too_low');
  }

  // 3. Le candidat doit posséder toutes les compétences obligatoires (si l'offre en exige)
  if (offer.requiredSkills.length > 0) {
    const profileSkillIds = new Set(profile.skills);
    const missingSkills = offer.requiredSkills.filter((skillId) => !profileSkillIds.has(skillId));
    if (missingSkills.length > 0) {
      reasons.push('missing_required_skills');
    }
  }

  // 4. Disponibilité : au moins un jour en commun avec l'offre
  // Si l'offre a un schedule.days défini, on vérifie qu'il y a chevauchement avec le profil
  // Si l'offre n'a pas de schedule ou le profil n'a pas d'availability, on accepte (lenient)
  if (offer.schedule?.days && offer.schedule.days.length > 0 && profile.availability?.days && profile.availability.days.length > 0) {
    const offerDays = new Set(offer.schedule.days);
    const profileDays = new Set(profile.availability.days);
    const hasCommonDay = [...offerDays].some((day) => profileDays.has(day));
    if (!hasCommonDay) {
      reasons.push('no_availability_overlap');
    }
  }

  // 5. Proximité (filtre dur) : si les deux positions existent, la distance doit être <= MAX_PROXIMITY_KM
  if (offer.location?.coordinates && profile.location?.coordinates) {
    const distance = haversineDistance(offer.location.coordinates, profile.location.coordinates);
    if (distance > MAX_PROXIMITY_KM) {
      reasons.push('too_far');
    }
  }

  return {
    passed: reasons.length === 0,
    reasons,
  };
}

/**
 * Calcule un score de 0 à 100 pour un profil vis-à-vis d'une offre.
 * Retourne le score total et le détail par critère.
 */
export function score(offer: Offer, profile: Profile): ScoreResult {
  const breakdown: ScoreContribution[] = [];

  // 1. Compétences : % des compétences requises couvertes par le profil
  let skillsValue = 0;
  if (offer.requiredSkills.length > 0) {
    const profileSkillIds = new Set(profile.skills);
    const coveredCount = offer.requiredSkills.filter((skillId) => profileSkillIds.has(skillId)).length;
    skillsValue = (coveredCount / offer.requiredSkills.length) * 100;
  } else {
    // Pas de compétence requise = score neutre à 100
    skillsValue = 100;
  }
  const skillsContribution = (skillsValue / 100) * SCORING_WEIGHTS.skills * 100;
  breakdown.push({
    criterion: 'skills',
    weight: SCORING_WEIGHTS.skills,
    value: skillsValue,
    contribution: skillsContribution,
  });

  // 2. Note moyenne : normalisée sur 100 (note / 5 * 100)
  // Si aucune évaluation (ratingCount = 0), on assigne un score neutre de 50
  // Justification : un profil sans historique n'est ni bon ni mauvais, on évite de le pénaliser
  let ratingValue = 50; // Neutre par défaut
  if (profile.stats.ratingCount > 0 && profile.stats.ratingAvg > 0) {
    ratingValue = (profile.stats.ratingAvg / 5) * 100;
  }
  const ratingContribution = (ratingValue / 100) * SCORING_WEIGHTS.rating * 100;
  breakdown.push({
    criterion: 'rating',
    weight: SCORING_WEIGHTS.rating,
    value: ratingValue,
    contribution: ratingContribution,
  });

  // 3. Fiabilité : déjà sur une échelle 0-100
  const reliabilityValue = Math.min(100, Math.max(0, profile.stats.reliability));
  const reliabilityContribution = (reliabilityValue / 100) * SCORING_WEIGHTS.reliability * 100;
  breakdown.push({
    criterion: 'reliability',
    weight: SCORING_WEIGHTS.reliability,
    value: reliabilityValue,
    contribution: reliabilityContribution,
  });

  // 4. Expérience générale : combinaison missions et heures
  // On normalise avec un seuil arbitraire : 50 missions ou 200 heures = 100%
  const missionScore = Math.min(100, (profile.stats.missions / 50) * 100);
  const hoursScore = Math.min(100, (profile.stats.hours / 200) * 100);
  const experienceValue = Math.max(missionScore, hoursScore); // On prend le meilleur des deux
  const experienceContribution = (experienceValue / 100) * SCORING_WEIGHTS.experience * 100;
  breakdown.push({
    criterion: 'experience',
    weight: SCORING_WEIGHTS.experience,
    value: experienceValue,
    contribution: experienceContribution,
  });

  // 5. Expérience avec la marque : si le profil a déjà travaillé avec cette marque
  let brandExperienceValue = 0;
  if (offer.campaignBrand && profile.stats.brands.includes(offer.campaignBrand)) {
    brandExperienceValue = 100;
  }
  const brandExperienceContribution = (brandExperienceValue / 100) * SCORING_WEIGHTS.brandExperience * 100;
  breakdown.push({
    criterion: 'brandExperience',
    weight: SCORING_WEIGHTS.brandExperience,
    value: brandExperienceValue,
    contribution: brandExperienceContribution,
  });

  // 6. Proximité géographique : si les deux ont une localisation, calculer la distance
  let proximityValue = 50; // Par défaut score neutre si pas de localisation
  if (offer.location && profile.location) {
    const distance = haversineDistance(offer.location.coordinates, profile.location.coordinates);
    // Distance en km : 0-5km = 100, 5-25km = linéaire, >25km = 0
    if (distance <= 5) {
      proximityValue = 100;
    } else if (distance <= 25) {
      proximityValue = 100 - ((distance - 5) / 20) * 100;
    } else {
      proximityValue = 0;
    }
  }
  const proximityContribution = (proximityValue / 100) * SCORING_WEIGHTS.proximity * 100;
  breakdown.push({
    criterion: 'proximity',
    weight: SCORING_WEIGHTS.proximity,
    value: proximityValue,
    contribution: proximityContribution,
  });

  // Score total = somme des contributions (déjà en 0-100)
  const total = breakdown.reduce((sum, item) => sum + item.contribution, 0);

  return {
    total: Math.round(total * 100) / 100, // Arrondi à 2 décimales
    breakdown,
  };
}

/**
 * Calcule la distance en kilomètres entre deux points GPS (formule de Haversine)
 */
function haversineDistance(coords1: [number, number], coords2: [number, number]): number {
  const [lon1, lat1] = coords1;
  const [lon2, lat2] = coords2;

  const R = 6371; // Rayon de la Terre en km
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRadians(degrees: number): number {
  return degrees * (Math.PI / 180);
}
