import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('verifies the right password only, with a per-hash salt', async () => {
    const a = await hashPassword('correct-horse-battery');
    const b = await hashPassword('correct-horse-battery');
    expect(a).not.toBe(b);
    expect(await verifyPassword('correct-horse-battery', a)).toBe(true);
    expect(await verifyPassword('wrong-password-123', a)).toBe(false);
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  }, 20_000); // 4 real scrypt hashes: slow when every test file runs in parallel
});
