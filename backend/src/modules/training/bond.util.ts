import { addDays } from '../../common/utils/business-date.util';
import { addMonths } from '../payroll/payroll.calculator';

/** Aturan ikatan dinas training, sama dengan Pasal 8 kontrak kerja (web-admin/src/lib/contract.ts). */
const BOND_MONTHS = 24;
const MIN_PENALTY = 10_000_000;

export type BondState = 'PENDING' | 'ACTIVE' | 'ENDED' | 'DUE' | 'PAID' | 'CLOSED' | 'DECLINED' | 'CANCELLED' | 'VOID';

export interface BondFacts {
  id: string;
  status: 'PENDING' | 'SIGNED' | 'DECLINED' | 'CANCELLED';
  date: string;
  endDate: string;
  penalty: number;
  /** false: sesi batal atau dihapus, atau krunya tidak hadir */
  held: boolean;
  settledExitId: string | null;
}
export interface ExitFacts {
  id: string;
  type: 'RESIGN' | 'TERMINATION';
  lastWorkingDate: string;
}

/** Hari terakhir ikatan: training 10 Januari 2027 mengikat sampai 9 Januari 2029. */
export const bondEnd = (date: string) => addDays(addMonths(date, BOND_MONTHS), -1);
export const bondPenalty = (cost: number) => Math.max(MIN_PENALTY, cost * 3);

/** Ikatan yang ditagih bila berhenti pada `lastDay`: hanya satu, yang ganti ruginya terbesar. */
export function dueBond<T extends BondFacts>(bonds: T[], lastDay: string): T | null {
  return bonds
    .filter((b) => b.status === 'SIGNED' && b.held && b.date <= lastDay && lastDay < b.endDate)
    .reduce<T | null>((top, b) => (!top || b.penalty > top.penalty || (b.penalty === top.penalty && b.id < top.id) ? b : top), null);
}

/** Proses keluar pertama setelah training; yang dibatalkan tidak ikut dikirim ke sini. */
export const exitOf = (bond: BondFacts, exits: ExitFacts[]) =>
  exits.filter((e) => e.lastWorkingDate >= bond.date).sort((a, b) => a.lastWorkingDate.localeCompare(b.lastWorkingDate))[0] ?? null;

/** Keadaan satu ikatan. `all`: semua ikatan karyawan yang sama. */
export function bondState(bond: BondFacts, all: BondFacts[], exits: ExitFacts[], today: string): BondState {
  if (bond.status === 'DECLINED' || bond.status === 'CANCELLED') return bond.status;
  if (!bond.held) return 'VOID';
  const exit = exitOf(bond, exits);
  if (bond.status === 'PENDING') return exit ? 'VOID' : 'PENDING';
  if (exit) {
    if (exit.lastWorkingDate >= bond.endDate) return 'ENDED';
    if (exit.type !== 'RESIGN' || dueBond(all, exit.lastWorkingDate)?.id !== bond.id) return 'CLOSED';
    return bond.settledExitId === exit.id ? 'PAID' : 'DUE';
  }
  return today > bond.endDate ? 'ENDED' : 'ACTIVE';
}
