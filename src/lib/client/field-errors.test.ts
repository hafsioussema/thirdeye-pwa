import { describe, expect, it } from 'vitest';
import { fieldErrors } from './field-errors';

describe('fieldErrors', () => {
  it('reads the field of each validation message', () => {
    expect([...fieldErrors({ message: ['name: Too small', 'location.lat: Too big', 'body: Unrecognized key'] })]).toEqual(['name', 'location']);
  });

  it('accepts a single message and ignores anything else', () => {
    expect([...fieldErrors({ message: 'placeId: unknown place' })]).toEqual(['placeId']);
    expect(fieldErrors({ message: 'Store was saved somewhere else' }).size).toBe(0);
    expect(fieldErrors(null).size).toBe(0);
    expect(fieldErrors('oops').size).toBe(0);
  });
});
