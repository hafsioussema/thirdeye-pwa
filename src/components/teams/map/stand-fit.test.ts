import { describe, expect, it } from 'vitest';
import { fitSkills, standTopics } from './stand-fit';

describe('stand fit', () => {
  it('matches skills to the model, the department and the stand words', () => {
    const phoneBar = standTopics({ name: 'Ooredoo', template: 'telecom' });
    expect(fitSkills(['Sales pitch', 'Telecom', 'French'], phoneBar)).toEqual(['Sales pitch', 'Telecom']);
    expect(fitSkills(['Tasting', 'English'], standTopics({ name: 'Danone yogurt' }))).toEqual(['Tasting']);
    expect(fitSkills(['Beauty', 'Arabic'], standTopics({ name: 'Beauty aisle', template: 'counter' }))).toEqual(['Beauty']);
    expect(fitSkills(['Telecom'], standTopics({ name: 'Telecom corner' }))).toEqual(['Telecom']);
  });

  it('finds nothing for unrelated skills', () => {
    expect(fitSkills(['Arabic', 'French', 'Kids events'], standTopics({ name: 'Ooredoo', template: 'telecom' }))).toEqual([]);
    expect(fitSkills([], standTopics({ name: 'Aisle 7' }))).toEqual([]);
  });
});
