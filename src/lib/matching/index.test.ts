import { describe, it, expect } from 'vitest';
import { hardFilters, score, SCORING_WEIGHTS, MATCHING_RULES_VERSION } from './index';
import { CareerLevelKey } from '@/lib/career/levels';
import { Role } from '@/lib/auth/roles';

describe('matching rules version', () => {
  it('exports a stable version number', () => {
    expect(MATCHING_RULES_VERSION).toBe(1);
  });
});

describe('scoring weights', () => {
  it('sum to 1.00', () => {
    const sum = Object.values(SCORING_WEIGHTS).reduce((acc, weight) => acc + weight, 0);
    expect(sum).toBe(1.0);
  });

  it('are all positive', () => {
    Object.values(SCORING_WEIGHTS).forEach((weight) => {
      expect(weight).toBeGreaterThan(0);
    });
  });
});

describe('hardFilters', () => {
  const baseOffer = {
    targetRole: Role.SALES_PROMOTER,
    requiredSkills: [],
    minLevel: CareerLevelKey.BEGINNER,
    startDate: new Date('2026-11-01'),
    endDate: new Date('2026-11-30'),
  };

  const baseProfile = {
    userId: 'user1',
    role: Role.SALES_PROMOTER,
    careerLevel: CareerLevelKey.BEGINNER,
    skills: [],
    stats: {
      missions: 0,
      hours: 0,
      brands: [],
      ratingAvg: 0,
      ratingCount: 0,
      reliability: 0,
    },
  };

  it('passes when all conditions are met', () => {
    const result = hardFilters(baseOffer, baseProfile);
    expect(result.passed).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it('fails when role does not match', () => {
    const profile = { ...baseProfile, role: Role.PROJECT_MANAGER };
    const result = hardFilters(baseOffer, profile);
    expect(result.passed).toBe(false);
    expect(result.reasons).toContain('role_mismatch');
  });

  it('fails when level is too low', () => {
    const offer = { ...baseOffer, minLevel: CareerLevelKey.CONFIRMED };
    const profile = { ...baseProfile, careerLevel: CareerLevelKey.BEGINNER };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(false);
    expect(result.reasons).toContain('level_too_low');
  });

  it('passes when level is exactly at minimum', () => {
    const offer = { ...baseOffer, minLevel: CareerLevelKey.CONFIRMED };
    const profile = { ...baseProfile, careerLevel: CareerLevelKey.CONFIRMED };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when level is above minimum', () => {
    const offer = { ...baseOffer, minLevel: CareerLevelKey.BEGINNER };
    const profile = { ...baseProfile, careerLevel: CareerLevelKey.SENIOR };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('fails when missing required skills', () => {
    const offer = { ...baseOffer, requiredSkills: ['skill1', 'skill2'] };
    const profile = { ...baseProfile, skills: ['skill1'] };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(false);
    expect(result.reasons).toContain('missing_required_skills');
  });

  it('passes when all required skills are present', () => {
    const offer = { ...baseOffer, requiredSkills: ['skill1', 'skill2'] };
    const profile = { ...baseProfile, skills: ['skill1', 'skill2', 'skill3'] };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when no required skills', () => {
    const offer = { ...baseOffer, requiredSkills: [] };
    const profile = { ...baseProfile, skills: [] };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when offer has no schedule specified', () => {
    const offer = { ...baseOffer, schedule: undefined };
    const profile = { ...baseProfile, availability: { days: ['sunday'] } };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when profile has no availability specified', () => {
    const offer = { ...baseOffer, schedule: { days: ['monday', 'tuesday'] } };
    const profile = { ...baseProfile, availability: undefined };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when profile availability days is empty', () => {
    const offer = { ...baseOffer, schedule: { days: ['monday', 'tuesday'] } };
    const profile = { ...baseProfile, availability: { days: [] } };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('fails when no availability overlap with offer schedule', () => {
    const offer = { ...baseOffer, schedule: { days: ['monday', 'tuesday'] } };
    const profile = { ...baseProfile, availability: { days: ['sunday'] } };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(false);
    expect(result.reasons).toContain('no_availability_overlap');
  });

  it('passes when there is availability overlap with offer schedule', () => {
    const offer = { ...baseOffer, schedule: { days: ['monday', 'tuesday'] } };
    const profile = { ...baseProfile, availability: { days: ['monday', 'sunday'] } };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('fails when distance exceeds 25km (hard filter)', () => {
    const offer = { ...baseOffer, location: { coordinates: [10.0, 36.0] as [number, number] } };
    const profile = { ...baseProfile, location: { coordinates: [10.3, 36.0] as [number, number] } }; // ~30km
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(false);
    expect(result.reasons).toContain('too_far');
  });

  it('passes when distance is exactly 25km', () => {
    const offer = { ...baseOffer, location: { coordinates: [10.0, 36.0] as [number, number] } };
    const profile = { ...baseProfile, location: { coordinates: [10.225, 36.0] as [number, number] } }; // ~25km
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when distance is under 25km', () => {
    const offer = { ...baseOffer, location: { coordinates: [10.0, 36.0] as [number, number] } };
    const profile = { ...baseProfile, location: { coordinates: [10.1, 36.0] as [number, number] } }; // ~10km
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });

  it('passes when no location data available', () => {
    const offer = { ...baseOffer, location: undefined };
    const profile = { ...baseProfile, location: undefined };
    const result = hardFilters(offer, profile);
    expect(result.passed).toBe(true);
  });
});

describe('score', () => {
  const baseOffer = {
    targetRole: Role.SALES_PROMOTER,
    requiredSkills: [],
    minLevel: CareerLevelKey.BEGINNER,
    startDate: new Date('2026-11-01'),
    endDate: new Date('2026-11-30'),
  };

  const baseProfile = {
    userId: 'user1',
    role: Role.SALES_PROMOTER,
    careerLevel: CareerLevelKey.BEGINNER,
    skills: [],
    stats: {
      missions: 0,
      hours: 0,
      brands: [],
      ratingAvg: 0,
      ratingCount: 0,
      reliability: 0,
    },
  };

  it('returns a score between 0 and 100', () => {
    const result = score(baseOffer, baseProfile);
    expect(result.total).toBeGreaterThanOrEqual(0);
    expect(result.total).toBeLessThanOrEqual(100);
  });

  it('returns breakdown with 6 criteria', () => {
    const result = score(baseOffer, baseProfile);
    expect(result.breakdown).toHaveLength(6);
    const criteria = result.breakdown.map((c) => c.criterion);
    expect(criteria).toContain('skills');
    expect(criteria).toContain('rating');
    expect(criteria).toContain('reliability');
    expect(criteria).toContain('experience');
    expect(criteria).toContain('brandExperience');
    expect(criteria).toContain('proximity');
  });

  it('breakdown contributions sum to total score', () => {
    const result = score(baseOffer, baseProfile);
    const sum = result.breakdown.reduce((acc, c) => acc + c.contribution, 0);
    expect(Math.abs(sum - result.total)).toBeLessThan(0.01); // Tolérance pour arrondi
  });

  it('gives 100 for skills when no skills required', () => {
    const offer = { ...baseOffer, requiredSkills: [] };
    const profile = { ...baseProfile, skills: [] };
    const result = score(offer, profile);
    const skillsCriterion = result.breakdown.find((c) => c.criterion === 'skills');
    expect(skillsCriterion?.value).toBe(100);
  });

  it('gives 100 for skills when all skills covered', () => {
    const offer = { ...baseOffer, requiredSkills: ['skill1', 'skill2'] };
    const profile = { ...baseProfile, skills: ['skill1', 'skill2', 'skill3'] };
    const result = score(offer, profile);
    const skillsCriterion = result.breakdown.find((c) => c.criterion === 'skills');
    expect(skillsCriterion?.value).toBe(100);
  });

  it('gives 50 for skills when half are covered', () => {
    const offer = { ...baseOffer, requiredSkills: ['skill1', 'skill2'] };
    const profile = { ...baseProfile, skills: ['skill1'] };
    const result = score(offer, profile);
    const skillsCriterion = result.breakdown.find((c) => c.criterion === 'skills');
    expect(skillsCriterion?.value).toBe(50);
  });

  it('gives 50 (neutral) for rating when no ratings', () => {
    const profile = { ...baseProfile, stats: { ...baseProfile.stats, ratingCount: 0, ratingAvg: 0 } };
    const result = score(baseOffer, profile);
    const ratingCriterion = result.breakdown.find((c) => c.criterion === 'rating');
    expect(ratingCriterion?.value).toBe(50);
  });

  it('normalizes rating on scale 0-100', () => {
    const profile = { ...baseProfile, stats: { ...baseProfile.stats, ratingCount: 10, ratingAvg: 5 } };
    const result = score(baseOffer, profile);
    const ratingCriterion = result.breakdown.find((c) => c.criterion === 'rating');
    expect(ratingCriterion?.value).toBe(100);
  });

  it('normalizes rating 2.5/5 to 50', () => {
    const profile = { ...baseProfile, stats: { ...baseProfile.stats, ratingCount: 5, ratingAvg: 2.5 } };
    const result = score(baseOffer, profile);
    const ratingCriterion = result.breakdown.find((c) => c.criterion === 'rating');
    expect(ratingCriterion?.value).toBe(50);
  });

  it('bounds reliability to 0-100', () => {
    const profile1 = { ...baseProfile, stats: { ...baseProfile.stats, reliability: -10 } };
    const result1 = score(baseOffer, profile1);
    const reliabilityCriterion1 = result1.breakdown.find((c) => c.criterion === 'reliability');
    expect(reliabilityCriterion1?.value).toBe(0);

    const profile2 = { ...baseProfile, stats: { ...baseProfile.stats, reliability: 150 } };
    const result2 = score(baseOffer, profile2);
    const reliabilityCriterion2 = result2.breakdown.find((c) => c.criterion === 'reliability');
    expect(reliabilityCriterion2?.value).toBe(100);
  });

  it('scales experience based on missions and hours', () => {
    const profile1 = { ...baseProfile, stats: { ...baseProfile.stats, missions: 25, hours: 0 } };
    const result1 = score(baseOffer, profile1);
    const expCriterion1 = result1.breakdown.find((c) => c.criterion === 'experience');
    expect(expCriterion1?.value).toBe(50); // 25/50 * 100

    const profile2 = { ...baseProfile, stats: { ...baseProfile.stats, missions: 0, hours: 100 } };
    const result2 = score(baseOffer, profile2);
    const expCriterion2 = result2.breakdown.find((c) => c.criterion === 'experience');
    expect(expCriterion2?.value).toBe(50); // 100/200 * 100
  });

  it('caps experience at 100', () => {
    const profile = { ...baseProfile, stats: { ...baseProfile.stats, missions: 100, hours: 500 } };
    const result = score(baseOffer, profile);
    const expCriterion = result.breakdown.find((c) => c.criterion === 'experience');
    expect(expCriterion?.value).toBe(100);
  });

  it('gives 0 for brand experience when brand not in profile', () => {
    const offer = { ...baseOffer, campaignBrand: 'BrandX' };
    const profile = { ...baseProfile, stats: { ...baseProfile.stats, brands: ['BrandY'] } };
    const result = score(offer, profile);
    const brandCriterion = result.breakdown.find((c) => c.criterion === 'brandExperience');
    expect(brandCriterion?.value).toBe(0);
  });

  it('gives 100 for brand experience when brand matches', () => {
    const offer = { ...baseOffer, campaignBrand: 'BrandX' };
    const profile = { ...baseProfile, stats: { ...baseProfile.stats, brands: ['BrandX', 'BrandY'] } };
    const result = score(offer, profile);
    const brandCriterion = result.breakdown.find((c) => c.criterion === 'brandExperience');
    expect(brandCriterion?.value).toBe(100);
  });

  it('gives 50 for proximity when no location data', () => {
    const result = score(baseOffer, baseProfile);
    const proximityCriterion = result.breakdown.find((c) => c.criterion === 'proximity');
    expect(proximityCriterion?.value).toBe(50);
  });

  it('gives 100 for proximity when distance <= 5km', () => {
    const offer = { ...baseOffer, location: { coordinates: [10.0, 36.0] as [number, number] } };
    const profile = { ...baseProfile, location: { coordinates: [10.01, 36.01] as [number, number] } }; // ~1.5km
    const result = score(offer, profile);
    const proximityCriterion = result.breakdown.find((c) => c.criterion === 'proximity');
    expect(proximityCriterion?.value).toBe(100);
  });

  it('scales proximity linearly between 5-25km', () => {
    const offer = { ...baseOffer, location: { coordinates: [10.0, 36.0] as [number, number] } };
    const profile = { ...baseProfile, location: { coordinates: [10.15, 36.0] as [number, number] } }; // ~15km
    const result = score(offer, profile);
    const proximityCriterion = result.breakdown.find((c) => c.criterion === 'proximity');
    expect(proximityCriterion!.value).toBeGreaterThan(0);
    expect(proximityCriterion!.value).toBeLessThan(100);
  });

  it('gives 0 for proximity when distance > 25km', () => {
    const offer = { ...baseOffer, location: { coordinates: [10.0, 36.0] as [number, number] } };
    const profile = { ...baseProfile, location: { coordinates: [11.0, 36.0] as [number, number] } }; // ~90km
    const result = score(offer, profile);
    const proximityCriterion = result.breakdown.find((c) => c.criterion === 'proximity');
    expect(proximityCriterion?.value).toBe(0);
  });

  it('produces stable order for equal profiles', () => {
    const profile1 = { ...baseProfile, userId: 'user1' };
    const profile2 = { ...baseProfile, userId: 'user2' };
    const result1 = score(baseOffer, profile1);
    const result2 = score(baseOffer, profile2);
    expect(result1.total).toBe(result2.total);
    expect(result1.breakdown).toEqual(result2.breakdown);
  });

  it('produces a perfect score for an ideal candidate', () => {
    const offer = {
      ...baseOffer,
      requiredSkills: ['skill1', 'skill2'],
      location: { coordinates: [10.0, 36.0] as [number, number] },
      campaignBrand: 'BrandX',
    };
    const profile = {
      ...baseProfile,
      skills: ['skill1', 'skill2'],
      location: { coordinates: [10.0, 36.0] as [number, number] },
      stats: {
        missions: 50,
        hours: 200,
        brands: ['BrandX'],
        ratingAvg: 5,
        ratingCount: 20,
        reliability: 100,
      },
    };
    const result = score(offer, profile);
    expect(result.total).toBe(100);
  });

  it('produces a low score for a minimal candidate', () => {
    const offer = {
      ...baseOffer,
      requiredSkills: ['skill1', 'skill2'],
      location: { coordinates: [10.0, 36.0] as [number, number] },
      campaignBrand: 'BrandX',
    };
    const profile = {
      ...baseProfile,
      skills: [],
      location: { coordinates: [11.0, 36.0] as [number, number] },
      stats: {
        missions: 0,
        hours: 0,
        brands: [],
        ratingAvg: 0,
        ratingCount: 0,
        reliability: 0,
      },
    };
    const result = score(offer, profile);
    // Seul le rating neutre (50) contribue: 50 * 0.25 = 12.5
    // Tous les autres critères à 0
    expect(result.total).toBe(12.5);
  });
});
