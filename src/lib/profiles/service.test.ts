import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { toPublicProfile } from './service';

describe('toPublicProfile', () => {
  const profile = {
    _id: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    headline: 'Chef de projet terrain',
    bio: 'Expérience retail',
    phone: '+216 20 000 000',
    city: 'Tunis',
    location: { type: 'Point' as const, coordinates: [10.18, 36.8] as [number, number] },
    skills: [],
    experiences: [{ title: 'Mission', organization: 'Marque', startDate: new Date('2024-01-01'), endDate: null, description: 'Suivi' }],
    availability: { days: ['MONDAY'], from: '09:00', to: '17:00' },
    careerLevel: 'BEGINNER' as const,
    stats: { missions: 1, hours: 8, brands: [], campaigns: [], ratingAvg: 4, ratingCount: 1, reliability: 90 },
    shareToken: null,
    shareEnabled: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    user: { _id: new Types.ObjectId(), email: 'pm@example.test', name: 'Pam' },
    skillDocs: [{ _id: new Types.ObjectId(), name: 'Négociation', category: 'VENTE' as const }],
  };

  it('reveals contact only when explicitly requested', () => {
    const privateView = toPublicProfile(profile, { revealContact: false });
    const contactView = toPublicProfile(profile, { revealContact: true });

    expect(privateView).not.toHaveProperty('email');
    expect(privateView).not.toHaveProperty('phone');
    expect(contactView).toMatchObject({ email: 'pm@example.test', phone: '+216 20 000 000' });
  });
});
