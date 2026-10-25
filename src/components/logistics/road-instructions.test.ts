import { describe, expect, it } from 'vitest';
import fr from '../../../messages/fr.json';
import { distanceText, instruction, sentence } from './road-instructions';

// The French catalogue itself, with ICU-like {placeholders} filled in.
const t = (key: string, values: Record<string, string | number> = {}) => {
  const raw = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], fr.App.logistics.driver) as string;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));
};
const step = (type: string, modifier: string | null, name = '', exit: number | null = null) => ({ type, modifier, name, exit, distanceM: 100, location: { lat: 0, lng: 0 } });

describe('turn-by-turn wording', () => {
  it('says every kind of manoeuvre in plain French', () => {
    expect(instruction(t, step('turn', 'right', 'Avenue Habib Bourguiba'))).toBe('tournez à droite sur Avenue Habib Bourguiba');
    expect(instruction(t, step('turn', 'slight left'))).toBe('serrez à gauche');
    expect(instruction(t, step('continue', 'straight'))).toBe('continuez tout droit');
    expect(instruction(t, step('turn', 'uturn'))).toBe('faites demi-tour');
    expect(instruction(t, step('roundabout', 'right', 'RN1', 3))).toBe('au rond-point, prenez la sortie 3 sur RN1');
    expect(instruction(t, step('fork', 'left'))).toBe('à la fourche, tournez à gauche');
    expect(instruction(t, step('end of road', 'right'))).toBe('au bout de la route, tournez à droite');
    expect(instruction(t, step('off ramp', 'right'))).toBe('prenez la sortie');
    expect(instruction(t, step('arrive', null))).toBe('vous êtes arrivé');
    expect(instruction(t, step('new name', 'weird'))).toBe('continuez tout droit');
  });

  it('puts the distance first, rounded, and capitalises', () => {
    expect(distanceText(t, 12)).toBe('maintenant');
    expect(distanceText(t, 304)).toBe('dans 300 m');
    expect(distanceText(t, 1240)).toBe('dans 1,2 km');
    expect(sentence(`${distanceText(t, 304)}, ${instruction(t, step('turn', 'left'))}`)).toBe('Dans 300 m, tournez à gauche');
  });
});
