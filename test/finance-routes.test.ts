import { describe, expect, it } from 'vitest';
import { GUARDED, type RouteOptions, type Access } from '@/lib/http/route';
import { Role } from '@/lib/auth/roles';
import { GET as getCategories, POST as postCategories } from '@/app/api/finance/categories/route';
import { PUT as putCategory, DELETE as deleteCategory } from '@/app/api/finance/categories/[id]/route';
import { GET as getAllocations, POST as postAllocations } from '@/app/api/finance/allocations/route';
import { GET as getAllocation, PUT as putAllocation, DELETE as deleteAllocation } from '@/app/api/finance/allocations/[id]/route';
import { GET as getTransactions, POST as postTransactions } from '@/app/api/finance/transactions/route';
import { GET as getTransaction, PUT as putTransaction, DELETE as deleteTransaction } from '@/app/api/finance/transactions/[id]/route';
import { GET as getSummary } from '@/app/api/finance/summary/route';
import { GET as getReportPdf } from '@/app/api/finance/report/pdf/route';
import { PUT as putAnnualBudget } from '@/app/api/finance/annual-budget/route';

function getAccess(handler: unknown): Access {
  const opts = (handler as Record<symbol, RouteOptions<Access, unknown, unknown, unknown>>)[GUARDED];
  return opts.access;
}

describe('Finance Routes Role Boundaries and Permissions', () => {
  // Project managers are platform staff with no link to a company: data is scoped to `companyId: actor.id`,
  // so a PM would only ever see (and write into) an empty finance space of their own.
  it('every finance route is restricted to COMPANY and ADMIN (no PROJECT_MANAGER)', () => {
    const handlers = [
      getCategories, postCategories, putCategory, deleteCategory,
      getAllocations, postAllocations, getAllocation, putAllocation, deleteAllocation,
      getTransactions, postTransactions, getTransaction, putTransaction, deleteTransaction,
      getSummary, getReportPdf, putAnnualBudget,
    ];
    for (const h of handlers) expect(getAccess(h) as Role[]).toEqual([Role.COMPANY, Role.ADMIN]);
  });

  it('GET /api/finance/summary allows COMPANY and ADMIN, forbids HYPERMARKET and PROMOTER', () => {
    const access = getAccess(getSummary) as Role[];
    expect(access).toContain(Role.COMPANY);
    expect(access).toContain(Role.ADMIN);
    expect(access).not.toContain(Role.HYPERMARKET);
    expect(access).not.toContain(Role.SALES_PROMOTER);
  });

  it('GET /api/finance/report/pdf allows COMPANY and ADMIN', () => {
    const access = getAccess(getReportPdf) as Role[];
    expect(access).toContain(Role.COMPANY);
    expect(access).toContain(Role.ADMIN);
    expect(access).not.toContain(Role.HYPERMARKET);
    expect(access).not.toContain(Role.SALES_PROMOTER);
  });

  it('POST /api/finance/allocations is restricted to COMPANY and ADMIN', () => {
    const access = getAccess(postAllocations) as Role[];
    expect(access).toContain(Role.COMPANY);
    expect(access).toContain(Role.ADMIN);
    expect(access).not.toContain(Role.PROJECT_MANAGER);
    expect(access).not.toContain(Role.SALES_PROMOTER);
  });

  it('POST /api/finance/transactions allows COMPANY and ADMIN only', () => {
    const access = getAccess(postTransactions) as Role[];
    expect(access).toContain(Role.COMPANY);
    expect(access).toContain(Role.ADMIN);
    expect(access).not.toContain(Role.PROJECT_MANAGER);
    expect(access).not.toContain(Role.SALES_PROMOTER);
  });

  it('DELETE routes are restricted to COMPANY and ADMIN', () => {
    expect(getAccess(deleteCategory) as Role[]).toEqual([Role.COMPANY, Role.ADMIN]);
    expect(getAccess(deleteAllocation) as Role[]).toEqual([Role.COMPANY, Role.ADMIN]);
    expect(getAccess(deleteTransaction) as Role[]).toEqual([Role.COMPANY, Role.ADMIN]);
  });
});
