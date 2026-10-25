import { StoreLayoutModel } from '@/models/StoreLayout';
import { emptyLayout, makeObject } from '@/lib/layouts/schema';
import { describe, expect, it, vi } from 'vitest';
import { GUARDED, type RouteOptions, type Access } from '@/lib/http/route';
import { Role } from '@/lib/auth/roles';
import type { Principal } from '@/lib/auth/principal';
import { Store, type StoreDoc } from '@/models/Store';
import { Booking } from '@/models/Booking';
import { PromotionSpace } from '@/models/PromotionSpace';
import {
  getOrCreateStoreForUser,
  listBookingsForUser,
  getBookingCalendar,
  getStorePublicPlan,
} from '@/lib/spaces/service';
import { navFor } from '@/lib/nav';
import { Types } from 'mongoose';

// Handlers
import { GET as getStoresMine, PUT as putStoresMine } from '@/app/api/stores/mine/route';
import { GET as getFloorPlan, PUT as putFloorPlan } from '@/app/api/stores/mine/floor-plan/route';
import { GET as getZones, POST as postZones } from '@/app/api/spaces/zones/route';
import { GET as getSpaces, POST as postSpaces } from '@/app/api/spaces/route';
import { POST as postOffer } from '@/app/api/marketplace/offers/route';
import { GET as getBookings } from '@/app/api/bookings/route';
import { GET as getCalendar } from '@/app/api/bookings/calendar/route';
import { GET as getStorePlan } from '@/app/api/marketplace/stores/[id]/plan/route';

function getAccess(handler: unknown): Access {
  const opts = (handler as Record<symbol, RouteOptions<Access, unknown, unknown, unknown>>)[GUARDED];
  return opts.access;
}

describe('Hardened Role Boundaries & Mall Management Route Access', () => {
  describe('Mall routes access arrays', () => {
    it('GET /api/stores/mine allows HYPERMARKET and ADMIN read-only, forbids COMPANY and staff', () => {
      const access = getAccess(getStoresMine) as Role[];
      expect(access).toContain(Role.HYPERMARKET);
      expect(access).toContain(Role.ADMIN);
      expect(access).not.toContain(Role.COMPANY);
      expect(access).not.toContain(Role.PROJECT_MANAGER);
      expect(access).not.toContain(Role.SALES_PROMOTER);
      expect(access).not.toContain(Role.HR_MANAGER);
    });

    it('PUT /api/stores/mine allows ONLY HYPERMARKET (forbids ADMIN write, COMPANY write)', () => {
      const access = getAccess(putStoresMine) as Role[];
      expect(access).toEqual([Role.HYPERMARKET]);
    });

    it('GET /api/stores/mine/floor-plan allows HYPERMARKET and ADMIN read-only', () => {
      const access = getAccess(getFloorPlan) as Role[];
      expect(access).toContain(Role.HYPERMARKET);
      expect(access).toContain(Role.ADMIN);
      expect(access).not.toContain(Role.COMPANY);
    });

    it('PUT /api/stores/mine/floor-plan allows ONLY HYPERMARKET (forbids ADMIN write, COMPANY write)', () => {
      const access = getAccess(putFloorPlan) as Role[];
      expect(access).toEqual([Role.HYPERMARKET]);
    });

    it('GET /api/spaces/zones allows HYPERMARKET and ADMIN read-only, forbids COMPANY', () => {
      const access = getAccess(getZones) as Role[];
      expect(access).toContain(Role.HYPERMARKET);
      expect(access).toContain(Role.ADMIN);
      expect(access).not.toContain(Role.COMPANY);
    });

    it('POST /api/spaces/zones allows ONLY HYPERMARKET (forbids ADMIN and COMPANY)', () => {
      const access = getAccess(postZones) as Role[];
      expect(access).toEqual([Role.HYPERMARKET]);
    });

    it('GET /api/spaces allows HYPERMARKET and ADMIN read-only, forbids COMPANY', () => {
      const access = getAccess(getSpaces) as Role[];
      expect(access).toContain(Role.HYPERMARKET);
      expect(access).toContain(Role.ADMIN);
      expect(access).not.toContain(Role.COMPANY);
    });

    it('POST /api/spaces allows ONLY HYPERMARKET (forbids ADMIN and COMPANY)', () => {
      const access = getAccess(postSpaces) as Role[];
      expect(access).toEqual([Role.HYPERMARKET]);
    });

    it('POST /api/marketplace/offers allows ONLY HYPERMARKET (forbids ADMIN and COMPANY)', () => {
      const access = getAccess(postOffer) as Role[];
      expect(access).toEqual([Role.HYPERMARKET]);
    });
  });

  describe('ADMIN Supervision & Bookings Route Access', () => {
    it('GET /api/bookings allows HYPERMARKET, COMPANY, and ADMIN read-only', () => {
      const access = getAccess(getBookings) as Role[];
      expect(access).toContain(Role.HYPERMARKET);
      expect(access).toContain(Role.COMPANY);
      expect(access).toContain(Role.ADMIN);
      expect(access).not.toContain(Role.PROJECT_MANAGER);
      expect(access).not.toContain(Role.SALES_PROMOTER);
      expect(access).not.toContain(Role.HR_MANAGER);
    });

    it('GET /api/bookings/calendar allows HYPERMARKET, COMPANY, and ADMIN', () => {
      const access = getAccess(getCalendar) as Role[];
      expect(access).toContain(Role.HYPERMARKET);
      expect(access).toContain(Role.COMPANY);
      expect(access).toContain(Role.ADMIN);
    });

    it('GET /api/marketplace/stores/[id]/plan is accessible to any authenticated user', () => {
      const access = getAccess(getStorePlan);
      expect(access).toBe('any');
    });
  });

  describe('getOrCreateStoreForUser Auto-creation Rules', () => {
    it('auto-creates store for HYPERMARKET if none exists', async () => {
      const spyFind = vi.spyOn(Store, 'findOne').mockResolvedValue(null as never);
      const fakeStore = {
        _id: new Types.ObjectId(),
        name: 'test Hypermarket',
        chain: 'Indépendant',
        type: 'HYPERMARKET',
        ownerId: new Types.ObjectId('507f1f77bcf86cd799439011'),
        address: { street: 'Rue', city: 'Tunis', postalCode: '1000', country: 'Tunisie' },
        location: { type: 'Point', coordinates: [10, 36] },
        openingHours: '8-22',
        photos: [],
        contactEmail: 'hyper@test.com',
        contactPhone: '+216',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const spyCreate = vi.spyOn(Store, 'create').mockResolvedValue(fakeStore as never);

      const user = {
        id: '507f1f77bcf86cd799439011',
        role: Role.HYPERMARKET,
        email: 'hyper@test.com',
        status: 'ACTIVE',
      } as unknown as Principal;

      const res = await getOrCreateStoreForUser(user);
      expect(res.name).toBe('test Hypermarket');
      expect(spyCreate).toHaveBeenCalledOnce();

      spyFind.mockRestore();
      spyCreate.mockRestore();
    });

    it('returns 404 for ADMIN when no store exists (never auto-creates for ADMIN)', async () => {
      const spyFind = vi.spyOn(Store, 'findOne').mockResolvedValue(null as never);
      const spyCreate = vi.spyOn(Store, 'create');

      const adminUser = {
        id: '507f1f77bcf86cd799439022',
        role: Role.ADMIN,
        email: 'admin@thirdeye.com',
        status: 'ACTIVE',
      } as unknown as Principal;

      await expect(getOrCreateStoreForUser(adminUser)).rejects.toMatchObject({
        status: 404,
      });
      expect(spyCreate).not.toHaveBeenCalled();

      spyFind.mockRestore();
      spyCreate.mockRestore();
    });

    it('returns 403 for COMPANY (COMPANY must never create or own a store)', async () => {
      const spyFind = vi.spyOn(Store, 'findOne').mockResolvedValue(null as never);
      const spyCreate = vi.spyOn(Store, 'create');

      const companyUser = {
        id: '507f1f77bcf86cd799439033',
        role: Role.COMPANY,
        email: 'brand@coca.com',
        status: 'ACTIVE',
      } as unknown as Principal;

      await expect(getOrCreateStoreForUser(companyUser)).rejects.toMatchObject({
        status: 403,
      });
      expect(spyCreate).not.toHaveBeenCalled();

      spyFind.mockRestore();
      spyCreate.mockRestore();
    });
  });

  describe('listBookingsForUser Ownership & Supervision', () => {
    it('scopes HYPERMARKET to their own store bookings', async () => {
      const mockStore = { _id: new Types.ObjectId('507f1f77bcf86cd799439011') } as unknown as StoreDoc;
      const spyStore = vi.spyOn(Store, 'findOne').mockResolvedValue(mockStore as never);
      let capturedQuery: Record<string, unknown> = {};
      const spyBookingFind = vi.spyOn(Booking, 'find').mockImplementation((q: unknown) => {
        capturedQuery = q as Record<string, unknown>;
        return {
          sort: () => ({
            limit: () => Promise.resolve([]),
          }),
        } as never;
      });

      const user = { id: '507f1f77bcf86cd799439022', role: Role.HYPERMARKET, status: 'ACTIVE' } as unknown as Principal;
      await listBookingsForUser(user);

      expect(capturedQuery.storeId).toEqual(mockStore._id);

      spyStore.mockRestore();
      spyBookingFind.mockRestore();
    });

    it('scopes COMPANY to their own companyId', async () => {
      let capturedQuery: Record<string, unknown> = {};
      const spyBookingFind = vi.spyOn(Booking, 'find').mockImplementation((q: unknown) => {
        capturedQuery = q as Record<string, unknown>;
        return {
          sort: () => ({
            limit: () => Promise.resolve([]),
          }),
        } as never;
      });

      const user = { id: '507f1f77bcf86cd799439033', role: Role.COMPANY, status: 'ACTIVE' } as unknown as Principal;
      await listBookingsForUser(user);

      expect(capturedQuery.companyId).toEqual(new Types.ObjectId(user.id));

      spyBookingFind.mockRestore();
    });

    it('grants ADMIN supervision over all bookings across all stores', async () => {
      let capturedQuery: Record<string, unknown> = {};
      const spyBookingFind = vi.spyOn(Booking, 'find').mockImplementation((q: unknown) => {
        capturedQuery = q as Record<string, unknown>;
        return {
          sort: () => ({
            limit: () => Promise.resolve([]),
          }),
        } as never;
      });

      const user = { id: '507f1f77bcf86cd799439044', role: Role.ADMIN, status: 'ACTIVE' } as unknown as Principal;
      await listBookingsForUser(user);

      expect(capturedQuery).toEqual({});

      spyBookingFind.mockRestore();
    });
  });

  describe('Calendar Privacy Rule', () => {
    it('COMPANY sees strictly ACCEPTED bookings (day locks), never PENDING requests of competitors', async () => {
      let capturedQuery: Record<string, unknown> = {};
      const spyBookingFind = vi.spyOn(Booking, 'find').mockImplementation((q: unknown) => {
        capturedQuery = q as Record<string, unknown>;
        return {
          sort: () => Promise.resolve([]),
        } as never;
      });

      const user = { id: '507f1f77bcf86cd799439033', role: Role.COMPANY, status: 'ACTIVE' } as unknown as Principal;
      await getBookingCalendar(user, '507f1f77bcf86cd799439055');

      expect(capturedQuery.status).toBe('ACCEPTED');
      expect(capturedQuery.spaceId).toEqual(new Types.ObjectId('507f1f77bcf86cd799439055'));

      spyBookingFind.mockRestore();
    });

    it('HYPERMARKET retains full view of ACCEPTED and PENDING for its store', async () => {
      const mockStore = { _id: new Types.ObjectId('507f1f77bcf86cd799439011') } as unknown as StoreDoc;
      const spyStore = vi.spyOn(Store, 'findOne').mockResolvedValue(mockStore as never);
      let capturedQuery: Record<string, unknown> = {};
      const spyBookingFind = vi.spyOn(Booking, 'find').mockImplementation((q: unknown) => {
        capturedQuery = q as Record<string, unknown>;
        return {
          sort: () => Promise.resolve([]),
        } as never;
      });

      const user = { id: '507f1f77bcf86cd799439022', role: Role.HYPERMARKET, status: 'ACTIVE' } as unknown as Principal;
      await getBookingCalendar(user);

      expect(capturedQuery.status).toEqual({ $in: ['ACCEPTED', 'PENDING'] });
      expect(capturedQuery.storeId).toEqual(mockStore._id);

      spyStore.mockRestore();
      spyBookingFind.mockRestore();
    });

    it('ADMIN supervision retains full view of ACCEPTED and PENDING across all stores', async () => {
      let capturedQuery: Record<string, unknown> = {};
      const spyBookingFind = vi.spyOn(Booking, 'find').mockImplementation((q: unknown) => {
        capturedQuery = q as Record<string, unknown>;
        return {
          sort: () => Promise.resolve([]),
        } as never;
      });

      const user = { id: '507f1f77bcf86cd799439044', role: Role.ADMIN, status: 'ACTIVE' } as unknown as Principal;
      await getBookingCalendar(user);

      expect(capturedQuery.status).toEqual({ $in: ['ACCEPTED', 'PENDING'] });
      expect(capturedQuery.storeId).toBeUndefined();

      spyBookingFind.mockRestore();
    });
  });

  describe('getStorePublicPlan Public Store 3D Plan Endpoint', () => {
    it('returns public plan, active spaces with computed dimensions and spots', async () => {
      const fakeStore = {
        _id: new Types.ObjectId('507f1f77bcf86cd799439011'),
        name: 'Carrefour Mall',
        chain: 'Carrefour',
        type: 'HYPERMARKET',
        floorPlan: { version: 1, widthM: 32, depthM: 22 },
        isActive: true,
      };
      const fakeSpaces = [
        {
          _id: new Types.ObjectId('507f1f77bcf86cd799439022'),
          name: 'Stand Parfumerie',
          surfaceArea: 10,
          floorSpot: { x: 0.3, y: 0.4 },
          agentCapacity: 2,
          allowedActivities: ['ANIMATION'],
          equipmentProvided: ['Prise 220V'],
          status: 'ACTIVE',
        },
      ];

      const spyStore = vi.spyOn(Store, 'findOne').mockResolvedValue(fakeStore as never);
      const spyLayout = vi.spyOn(StoreLayoutModel, 'findOne').mockResolvedValue({ published: { ...emptyLayout(), calibrated: true, objects: [{ ...makeObject('stand', 's', 'Stand'), linkedSpaceId: String(fakeSpaces[0]._id) }] } } as never);
      const spySpaces = vi.spyOn(PromotionSpace, 'find').mockReturnValue({
        sort: () => Promise.resolve(fakeSpaces),
      } as never);

      const plan = await getStorePublicPlan('507f1f77bcf86cd799439011');
      expect(plan.storeId).toBe('507f1f77bcf86cd799439011');
      expect(plan.name).toBe('Carrefour Mall');
      expect(plan.spaces).toHaveLength(1);
      expect(plan.spaces[0].dimensions.width).toBeGreaterThan(0);
      expect(plan.spaces[0].dimensions.depth).toBeGreaterThan(0);

      spyStore.mockRestore();
      spySpaces.mockRestore();
      spyLayout.mockRestore();
    });

    it('throws 404 for non-existent or inactive store', async () => {
      const spyStore = vi.spyOn(Store, 'findOne').mockResolvedValue(null as never);

      await expect(getStorePublicPlan('507f1f77bcf86cd799439099')).rejects.toMatchObject({
        status: 404,
      });

      spyStore.mockRestore();
    });

    it('throws 400 for invalid store id', async () => {
      await expect(getStorePublicPlan('not-a-mongo-id')).rejects.toMatchObject({
        status: 400,
      });
    });
  });

  describe('Navigation & Guards Alignment', () => {
    it('COMPANY navigation does NOT contain /app/espaces', () => {
      const companyLinks = navFor.COMPANY.map((item) => item.href);
      expect(companyLinks).not.toContain('/app/espaces');
      expect(companyLinks).toContain('/app/reservations');
    });

    it('ADMIN navigation contains /app/reservations for bookings supervision', () => {
      const adminLinks = navFor.ADMIN.map((item) => item.href);
      expect(adminLinks).toContain('/app/reservations');
      expect(adminLinks).toContain('/app/utilisateurs');
      expect(adminLinks).not.toContain('/app/espaces');
    });
  });
});
