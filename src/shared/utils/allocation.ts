import { budgetStatus, type BudgetStatus } from '@shared/utils/budget';

export type AllocationKind = 'expense' | 'payout';

/** Status pos bagian orang: dari nominal yang sudah dibayar dibanding bagiannya. */
export type PayoutStatus = 'unpaid' | 'partial' | 'paid' | 'overpaid';

export function payoutStatus(paidMinor: number, plannedMinor: number): PayoutStatus {
  if (paidMinor <= 0) return 'unpaid';
  if (paidMinor < plannedMinor) return 'partial';
  return paidMinor > plannedMinor ? 'overpaid' : 'paid';
}

/** Status pos biaya memakai ambang yang sama dengan Budget (≥ 80% peringatan, > 100% over). */
export function expenseAllocationStatus(usedMinor: number, plannedMinor: number): BudgetStatus {
  return budgetStatus(usedMinor, plannedMinor > 0 ? plannedMinor : null);
}

export interface AllocationTotalsInput {
  /** Total pemasukan nyata project (dasar dana yang dibagi). */
  incomeMinor: number;
  /** Total pengeluaran project (semua, termasuk yang belum masuk pos). */
  expenseMinor: number;
  allocations: Array<{ plannedMinor: number; usedMinor: number }>;
}

export interface AllocationTotals {
  /** Jumlah rencana semua pos. */
  allocatedMinor: number;
  /** Dana masuk yang belum dibagi ke pos (negatif = alokasi melebihi dana masuk). */
  unallocatedMinor: number;
  /** Realisasi semua pos (terpakai + dibayar). */
  usedMinor: number;
  /** Pengeluaran project yang belum dimasukkan ke pos mana pun. */
  unassignedExpenseMinor: number;
  /** Sisa kas project = pemasukan − semua pengeluaran. */
  cashMinor: number;
}

export function allocationTotals({ incomeMinor, expenseMinor, allocations }: AllocationTotalsInput): AllocationTotals {
  const allocatedMinor = allocations.reduce((acc, a) => acc + a.plannedMinor, 0);
  const usedMinor = allocations.reduce((acc, a) => acc + a.usedMinor, 0);
  return {
    allocatedMinor,
    unallocatedMinor: incomeMinor - allocatedMinor,
    usedMinor,
    unassignedExpenseMinor: Math.max(0, expenseMinor - usedMinor),
    cashMinor: incomeMinor - expenseMinor,
  };
}
