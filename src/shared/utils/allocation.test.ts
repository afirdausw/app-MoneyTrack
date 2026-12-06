import { describe, expect, it } from 'vitest';
import { allocationTotals, expenseAllocationStatus, payoutStatus } from '@shared/utils/allocation';

describe('payoutStatus', () => {
  it('membedakan belum, sebagian, lunas, dan lebih bayar', () => {
    expect(payoutStatus(0, 2_000_000)).toBe('unpaid');
    expect(payoutStatus(1_000_000, 2_000_000)).toBe('partial');
    expect(payoutStatus(2_000_000, 2_000_000)).toBe('paid');
    expect(payoutStatus(2_500_000, 2_000_000)).toBe('overpaid');
  });
});

describe('expenseAllocationStatus', () => {
  it('memakai ambang budget', () => {
    expect(expenseAllocationStatus(500, 1000)).toBe('ok');
    expect(expenseAllocationStatus(800, 1000)).toBe('warning');
    expect(expenseAllocationStatus(1001, 1000)).toBe('over');
    expect(expenseAllocationStatus(10, 0)).toBe('none');
  });
});

describe('allocationTotals', () => {
  it('menghitung dana belum dialokasikan, pengeluaran tanpa pos, dan sisa kas', () => {
    const totals = allocationTotals({
      incomeMinor: 10_000_000,
      expenseMinor: 6_500_000,
      allocations: [
        { plannedMinor: 2_000_000, usedMinor: 2_350_000 },
        { plannedMinor: 1_500_000, usedMinor: 900_000 },
        { plannedMinor: 5_500_000, usedMinor: 3_000_000 },
      ],
    });
    expect(totals).toEqual({
      allocatedMinor: 9_000_000,
      unallocatedMinor: 1_000_000,
      usedMinor: 6_250_000,
      unassignedExpenseMinor: 250_000,
      cashMinor: 3_500_000,
    });
  });

  it('alokasi melebihi dana masuk menghasilkan sisa negatif', () => {
    const totals = allocationTotals({ incomeMinor: 5_000_000, expenseMinor: 0, allocations: [{ plannedMinor: 8_000_000, usedMinor: 0 }] });
    expect(totals.unallocatedMinor).toBe(-3_000_000);
  });
});
