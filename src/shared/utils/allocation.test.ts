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
  it('menghitung dana belum dialokasikan, pengeluaran tanpa pos, over, belum terbayar, dan proyeksi', () => {
    const totals = allocationTotals({
      incomeMinor: 10_000_000,
      expenseMinor: 6_500_000,
      allocations: [
        { kind: 'expense', plannedMinor: 2_000_000, usedMinor: 2_350_000 },
        { kind: 'expense', plannedMinor: 1_500_000, usedMinor: 900_000 },
        { kind: 'payout', plannedMinor: 5_500_000, usedMinor: 3_000_000 },
      ],
    });
    expect(totals).toEqual({
      allocatedMinor: 9_000_000,
      unallocatedMinor: 1_000_000,
      usedMinor: 6_250_000,
      unassignedExpenseMinor: 250_000,
      cashMinor: 3_500_000,
      overMinor: 350_000,
      overCount: 1,
      unpaidPayoutMinor: 2_500_000,
      unpaidPayoutCount: 1,
      remainingExpenseMinor: 600_000,
      // 3,5 jt − 2,5 jt (bagian belum dibayar) − 600 rb (sisa pos biaya)
      projectedMinor: 400_000,
    });
  });

  it('proyeksi negatif sama dengan total over bila seluruh dana sudah dialokasikan', () => {
    // Contoh nyata: dana 10,5 jt habis dialokasikan, dua pos biaya over.
    const totals = allocationTotals({
      incomeMinor: 10_500_000,
      expenseMinor: 7_291_540,
      allocations: [
        { kind: 'expense', plannedMinor: 525_000, usedMinor: 525_000 },
        { kind: 'expense', plannedMinor: 2_000_000, usedMinor: 2_201_540 },
        { kind: 'expense', plannedMinor: 500_000, usedMinor: 540_000 },
        { kind: 'expense', plannedMinor: 25_000, usedMinor: 25_000 },
        { kind: 'payout', plannedMinor: 1_900_000, usedMinor: 0 },
        { kind: 'payout', plannedMinor: 300_000, usedMinor: 0 },
        { kind: 'payout', plannedMinor: 500_000, usedMinor: 0 },
        { kind: 'payout', plannedMinor: 4_750_000, usedMinor: 4_000_000 },
      ],
    });
    expect(totals.overMinor).toBe(241_540);
    expect(totals.overCount).toBe(2);
    expect(totals.unpaidPayoutMinor).toBe(3_450_000);
    expect(totals.unpaidPayoutCount).toBe(4);
    expect(totals.remainingExpenseMinor).toBe(0);
    expect(totals.projectedMinor).toBe(-241_540);
  });

  it('bagian lebih bayar dihitung sebagai over, bukan belum terbayar', () => {
    const totals = allocationTotals({
      incomeMinor: 1_000_000,
      expenseMinor: 600_000,
      allocations: [{ kind: 'payout', plannedMinor: 500_000, usedMinor: 600_000 }],
    });
    expect(totals.overMinor).toBe(100_000);
    expect(totals.unpaidPayoutMinor).toBe(0);
  });

  it('alokasi melebihi dana masuk menghasilkan sisa negatif', () => {
    const totals = allocationTotals({
      incomeMinor: 5_000_000,
      expenseMinor: 0,
      allocations: [{ kind: 'expense', plannedMinor: 8_000_000, usedMinor: 0 }],
    });
    expect(totals.unallocatedMinor).toBe(-3_000_000);
  });
});
