import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@/lib/auth/roles';
import { hypermarketWallets } from '@/lib/campaigns/marketplace';
import { GUARDED, type Access, type RouteOptions } from '@/lib/http/route';
import { navFor } from '@/lib/nav';
import { User } from '@/models/User';
import { GET as getContract } from '@/app/api/campaigns/[id]/contracts/[contractId]/route';
import { GET as getPdf } from '@/app/api/campaigns/[id]/contracts/[contractId]/pdf/route';
import { POST as sign } from '@/app/api/campaigns/[id]/contracts/[contractId]/sign/route';
import { GET as verify } from '@/app/api/campaigns/[id]/contracts/[contractId]/verify/route';

const accessOf = (handler: unknown) => (handler as Record<symbol, RouteOptions<Access, unknown, unknown, unknown>>)[GUARDED].access;

// A stand contract has two parties, and each signs for itself: the hypermarket is never signed for.
describe('stand contract parties', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lets the brand and the hypermarket read, download, verify and sign, and nobody else', () => {
    for (const handler of [getContract, getPdf, sign, verify]) {
      expect(accessOf(handler)).toEqual([Role.COMPANY, Role.HYPERMARKET]);
    }
  });

  it('shows the contracts page to the hypermarket', () => {
    expect(navFor.HYPERMARKET.map((i) => i.href)).toContain('/app/contrats');
  });

  it("uses the wallet the store owner linked to their own account, not a shared test wallet", async () => {
    const owner = new Types.ObjectId();
    const findById = vi.spyOn(User, 'findById').mockReturnValue({ lean: async () => ({ walletAddress: '0xabc' }) } as never);
    expect(await hypermarketWallets.walletOf(String(owner))).toBe('0xabc');
    expect(String(findById.mock.calls[0][0])).toBe(String(owner));

    findById.mockReturnValue({ lean: async () => ({ walletAddress: null }) } as never);
    expect(await hypermarketWallets.walletOf(String(owner))).toBeNull(); // no wallet yet: nobody signs for it
  });

  it('has no wallet for an id that is not a user id', async () => {
    const findById = vi.spyOn(User, 'findById');
    expect(await hypermarketWallets.walletOf('not-an-id')).toBeNull();
    expect(findById).not.toHaveBeenCalled();
  });
});
