import { describe, expect, it } from 'vitest';
import { fallbackAnalysis, fallbackQuestions, WHISPER_NOISE } from './ai';
import { sniffAudio } from './service';

describe('AI video interview helpers', () => {
  it('drops what Whisper invents when nobody speaks, keeps real answers', () => {
    for (const noise of ["Sous-titrage ST' 501", "Sous-titres réalisés par la communauté d'Amara.org", "Merci d'avoir regardé cette vidéo !", '...', '']) {
      expect(WHISPER_NOISE.test(noise)).toBe(true);
    }
    for (const answer of ['Je suis animatrice depuis deux ans.', "Merci d'avoir regardé mon CV. J'ai trois ans d'expérience en vente."]) {
      expect(WHISPER_NOISE.test(answer)).toBe(false);
    }
  });

  it('asks three questions without AI, one on the first required skill', () => {
    const q = fallbackQuestions({ title: 'Animation', description: '', skills: ['Négociation'], minLevel: 'BEGINNER' });
    expect(q).toHaveLength(3);
    expect(q[1]).toContain('Négociation');
  });

  it('scores from answer length when AI is unavailable, and says so', () => {
    const long = Array.from({ length: 150 }, () => 'mot').join(' ');
    const a = fallbackAnalysis([
      { index: 0, question: 'Q1', transcript: '', durationSeconds: 0 },
      { index: 1, question: 'Q2', transcript: long, durationSeconds: 110 },
    ]);
    expect(a.source).toBe('RULES');
    expect(a.perQuestion.map((p) => p.score)).toEqual([1, 5]);
    expect(a.overall).toBe(50);
  });

  it('recognises audio from its bytes, not its label', () => {
    expect(sniffAudio(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBe('audio/webm');
    expect(sniffAudio(new Uint8Array([0x4f, 0x67, 0x67, 0x53]))).toBe('audio/ogg');
    expect(sniffAudio(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]))).toBe('audio/mp4');
    expect(sniffAudio(new TextEncoder().encode('<html>'))).toBeNull();
  });
});
