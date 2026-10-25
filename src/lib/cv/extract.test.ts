import { describe, expect, it } from 'vitest';
import { extractBio, extractCity, extractCv, extractFullName, extractPhone, matchSkills, normalize } from './extract';

const cv = (...lines: string[]) => lines.join('\n');

describe('normalize', () => {
  it('drops accents and case, unifies apostrophes and turns dashes into spaces', () => {
    expect(normalize('Événementiel')).toBe('evenementiel');
    expect(normalize('Check-in')).toBe('check in');
    expect(normalize('Encadrement d’équipe')).toBe("encadrement d'equipe");
  });
});

describe('extractPhone', () => {
  it('prefers a labelled number and stops at the first one', () => {
    expect(extractPhone('Téléphone: 77 508 93 44 / 76 321 44 55')).toBe('775089344');
  });
  it('drops the Tunisian prefix from a labelled number', () => {
    expect(extractPhone('Tel : +216 98 123 456')).toBe('98123456');
    expect(extractPhone('GSM 00216 98.123.456')).toBe('98123456');
  });
  it('finds an unlabelled Tunisian number as 8 digits', () => {
    expect(extractPhone(cv('Karim Ben Salem', '+216 98-123-456', 'Tunis'))).toBe('98123456');
  });
  it('falls back to an international number', () => {
    expect(extractPhone(cv('Jean Dupont', '+33 6 12 34 56 78'))).toBe('+33612345678');
  });
  it('never takes 8 digits out of a longer number', () => {
    expect(extractPhone('Matricule 1234567890123')).toBeNull();
  });
});

describe('extractFullName', () => {
  it('builds "First Last" from Nom / Prénom fields', () => {
    expect(extractFullName(cv('CURRICULUM VITAE', 'Nom : DIOP', 'Prénom : Seydina Mouhamed'))).toBe('Seydina Mouhamed Diop');
  });
  it('reads a "Nom et prénom" field', () => {
    expect(extractFullName('Nom et prénom : sarra ben ali')).toBe('Sarra Ben Ali');
  });
  it('takes the first line that looks like a name, skipping section titles', () => {
    expect(extractFullName(cv('Curriculum Vitae', 'Informations Personnelles', 'Karim Ben Salem', 'karim@mail.tn'))).toBe('Karim Ben Salem');
  });
  it('title-cases a name written in capitals', () => {
    expect(extractFullName(cv('SARRA BEN-ALI', 'Tunis'))).toBe('Sarra Ben-Ali');
  });
  it('returns null when nothing looks like a name', () => {
    expect(extractFullName(cv('cv 2026', 'contact@mail.tn'))).toBeNull();
  });
});

describe('extractCity', () => {
  it('reads the address line, and the next line when it is not another field', () => {
    expect(extractCity(cv('Adresse :', '12 rue de Marseille, La Marsa', 'Email : a@b.tn'))).toBe('La Marsa');
  });
  it('prefers the longest town name', () => {
    expect(extractCity('Adresse : Hammam Sousse')).toBe('Hammam Sousse');
  });
  it('matches whole words only (Tunisie is not Tunis)', () => {
    expect(extractCity(cv('Karim Ben Salem', 'Nationalité : Tunisie'))).toBeNull();
  });
  it('ignores the place of birth and stops at the first section title', () => {
    expect(extractCity(cv('Karim Ben Salem', 'Né le 2 mai 2000 à Sfax', 'Expérience', 'Stage à Sousse'))).toBeNull();
    expect(extractCity(cv('Karim Ben Salem', 'Né à Sfax', 'Ariana', 'Expérience'))).toBe('Ariana');
  });
  it('refuses a foreign address', () => {
    expect(extractCity('Adresse : Dakar, Sénégal')).toBeNull();
  });
});

describe('extractBio', () => {
  it('keeps the first three sentences of the profile section', () => {
    const text = cv('Karim', 'PROFIL', 'Un. Deux ! Trois ? Quatre.', 'Expérience', 'Carrefour');
    expect(extractBio(text)).toBe('Un. Deux ! Trois ?');
  });
  it('stops at a blank line or the next section', () => {
    expect(extractBio(cv('À propos', 'Animateur commercial.', '', 'Autre chose.'))).toBe('Animateur commercial.');
    expect(extractBio(cv('Résumé', 'Vendeur terrain.', 'Compétences', 'Négociation'))).toBe('Vendeur terrain.');
  });
  it('is null without a profile section', () => {
    expect(extractBio(cv('Karim', 'Expérience', 'Carrefour'))).toBeNull();
  });
});

describe('matchSkills', () => {
  it('maps synonyms to the canonical skill names, in list order', () => {
    expect(matchSkills('Animatrice, gestion de stock, english et FRANÇAIS. Merchandiser.')).toEqual([
      'Merchandising',
      'Animation commerciale',
      'Gestion des stocks',
      'Anglais',
      'Français',
    ]);
  });
  it('matches whole words only', () => {
    expect(matchSkills('stockage, eventuellement')).toEqual([]);
  });
  it("handles typographic apostrophes (Encadrement d'équipe)", () => {
    expect(matchSkills('Chef d’équipe')).toEqual(["Encadrement d'équipe"]);
  });
});

describe('extractCv', () => {
  it('reads a whole CV', () => {
    const text = cv(
      'Karim Ben Salem',
      'Telephone : 98 123 456',
      'Adresse : La Marsa, Tunis',
      'PROFIL',
      "Animateur commercial avec trois ans d'experience en grande distribution. Habitue a la mise en rayon et au merchandising.",
      'EXPERIENCE',
      'Animation commerciale chez Carrefour, inventaire et gestion des stocks.',
      'LANGUES',
      'Arabe, Francais, Anglais',
    );
    expect(extractCv(text)).toEqual({
      fullName: 'Karim Ben Salem',
      phone: '98123456',
      city: 'La Marsa',
      bio: "Animateur commercial avec trois ans d'experience en grande distribution. Habitue a la mise en rayon et au merchandising.",
      skills: ['Inventaire', 'Merchandising', 'Mise en rayon', 'Animation commerciale', 'Gestion des stocks', 'Anglais', 'Arabe', 'Français'],
    });
  });
});
