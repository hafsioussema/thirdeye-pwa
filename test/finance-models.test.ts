import { describe, expect, it } from 'vitest';
import { ExpenseCategory, DEFAULT_EXPENSE_CATEGORIES } from '@/models/ExpenseCategory';
import { BudgetAllocation, ALLOCATION_TYPES, ALLOCATION_STATUSES } from '@/models/BudgetAllocation';
import { Transaction, TRANSACTION_TYPES, TRANSACTION_STATUSES, PAYMENT_METHODS } from '@/models/Transaction';
import { Notification, NotificationType } from '@/models/Notification';

describe('Finance Mongoose Models', () => {
  describe('ExpenseCategory Model', () => {
    it('defines schema paths and default values correctly', () => {
      expect(ExpenseCategory.collection.name).toBe('expensecategories');
      expect(ExpenseCategory.schema.path('code').isRequired).toBe(true);
      expect(ExpenseCategory.schema.path('name').isRequired).toBe(true);
      expect(ExpenseCategory.schema.path('isDefault')).toBeDefined();
      expect(ExpenseCategory.schema.path('isActive')).toBeDefined();
    });

    it('contains all required business categories in default seed definition', () => {
      const required = ['transport', 'impression', 'evenements', 'digital', 'salaires_equipe'];
      const defaultCodes = DEFAULT_EXPENSE_CATEGORIES.map((c) => c.code);
      for (const r of required) {
        expect(defaultCodes).toContain(r);
      }
    });
  });

  describe('BudgetAllocation Model', () => {
    it('defines allocation types including region and team', () => {
      expect(ALLOCATION_TYPES).toContain('region');
      expect(ALLOCATION_TYPES).toContain('team');
      expect(ALLOCATION_TYPES).toContain('campaign');
      expect(ALLOCATION_TYPES).toContain('category');
      expect(ALLOCATION_TYPES).toContain('general');

      expect(BudgetAllocation.collection.name).toBe('budgetallocations');
      expect(BudgetAllocation.schema.path('companyId').isRequired).toBe(true);
      expect(BudgetAllocation.schema.path('allocatedAmount').isRequired).toBe(true);
      expect(BudgetAllocation.schema.path('startDate').isRequired).toBe(true);
      expect(BudgetAllocation.schema.path('endDate').isRequired).toBe(true);
    });

    it('has alertsTriggered structure for 80%, 90% and 100% threshold tracking', () => {
      expect(BudgetAllocation.schema.path('alertsTriggered.at80')).toBeDefined();
      expect(BudgetAllocation.schema.path('alertsTriggered.at90')).toBeDefined();
      expect(BudgetAllocation.schema.path('alertsTriggered.at100')).toBeDefined();
      expect(BudgetAllocation.schema.path('alertThresholds')).toBeDefined();
    });
  });

  describe('Transaction Model', () => {
    it('defines entry/exit types and status states', () => {
      expect(TRANSACTION_TYPES).toContain('expense');
      expect(TRANSACTION_TYPES).toContain('income');
      expect(TRANSACTION_TYPES).toContain('transfer');

      expect(TRANSACTION_STATUSES).toContain('pending');
      expect(TRANSACTION_STATUSES).toContain('validated');
      expect(TRANSACTION_STATUSES).toContain('rejected');

      expect(PAYMENT_METHODS).toContain('virement');
      expect(PAYMENT_METHODS).toContain('cheque');
      expect(PAYMENT_METHODS).toContain('especes');
      expect(PAYMENT_METHODS).toContain('carte');
    });

    it('supports receipt attachment metadata with GridFS fileId', () => {
      expect(Transaction.collection.name).toBe('transactions');
      expect(Transaction.schema.path('amount').isRequired).toBe(true);
      expect(Transaction.schema.path('category').isRequired).toBe(true);
      expect(Transaction.schema.path('label').isRequired).toBe(true);
      expect(Transaction.schema.path('date').isRequired).toBe(true);
      expect(Transaction.schema.path('receipt.fileId')).toBeDefined();
      expect(Transaction.schema.path('receipt.type')).toBeDefined();
    });
  });

  describe('Notification Model with Budget Alerts', () => {
    it('supports BUDGET_ALERT in NotificationType enum', () => {
      expect(NotificationType.BUDGET_ALERT).toBe('BUDGET_ALERT');
      expect(Notification.schema.path('type')).toBeDefined();
      expect(Notification.schema.path('allocationId')).toBeDefined();
    });
  });
});
