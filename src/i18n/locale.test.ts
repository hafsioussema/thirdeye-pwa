import { describe, expect, it } from 'vitest';
import { Role } from '@/lib/auth/roles';
import { localeForUser, localeFromAcceptLanguage } from './locale';

describe('localeFromAcceptLanguage', () => {
  it('reads the preferred language between French and English', () => {
    expect(localeFromAcceptLanguage('en-US,en;q=0.9,fr;q=0.8')).toBe('en');
    expect(localeFromAcceptLanguage('fr-FR,fr;q=0.9,en;q=0.8')).toBe('fr');
    expect(localeFromAcceptLanguage('ar-TN,en;q=0.7,fr;q=0.9')).toBe('fr'); // French ranks higher than English
    expect(localeFromAcceptLanguage('ar-TN,en;q=0.7')).toBe('en');
  });

  it('falls back to French', () => {
    expect(localeFromAcceptLanguage(null)).toBe('fr');
    expect(localeFromAcceptLanguage('')).toBe('fr');
    expect(localeFromAcceptLanguage('de-DE,ar;q=0.8')).toBe('fr');
  });
});

describe('localeForUser', () => {
  it('follows the device for the brand and the hypermarket only', () => {
    expect(localeForUser(Role.COMPANY, 'en-GB')).toBe('en');
    expect(localeForUser(Role.HYPERMARKET, 'en-GB')).toBe('en');
    expect(localeForUser(Role.COMPANY, 'fr-FR')).toBe('fr');
    expect(localeForUser(Role.PROJECT_MANAGER, 'fr-FR')).toBe('en'); // the PM area stays English
    expect(localeForUser(Role.HR_MANAGER, 'en-GB')).toBe('fr'); // other roles stay French
  });
});
