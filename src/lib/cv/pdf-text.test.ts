import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractCv } from './extract';
import { pdfText } from './pdf-text';

// Fictitious CV (test/fixtures/cv-sample.pdf): accents, and the phone line drawn as two pieces side by side.
const sample = () => new Uint8Array(readFileSync('test/fixtures/cv-sample.pdf'));

describe('pdfText', () => {
  it('rebuilds one line of text per line of the page, accents included', async () => {
    const text = await pdfText(sample());
    expect(text.split('\n').slice(0, 4)).toEqual(['Sarra Ben Ali', 'Téléphone : +216 98 123 456', 'Adresse : Hammam Sousse', 'PROFIL']);
  });

  it('gives the same fields as the former Python extractor (pdfplumber) on the same PDF', async () => {
    expect(extractCv(await pdfText(sample()))).toEqual({
      fullName: 'Sarra Ben Ali',
      phone: '98123456',
      city: 'Hammam Sousse',
      bio: 'Animatrice commerciale avec quatre ans en grande distribution. Spécialiste de la mise en rayon. Disponible les week-ends.',
      skills: ['Mise en rayon', 'Négociation', 'Animation commerciale', "Encadrement d'équipe", 'Gestion des stocks', 'Anglais', 'Arabe', 'Français'],
    });
  });

  it('rejects a file that is not a PDF', async () => {
    await expect(pdfText(new TextEncoder().encode('not a pdf'))).rejects.toThrow();
  });
});
