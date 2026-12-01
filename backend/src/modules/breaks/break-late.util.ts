import { businessDateTime } from '../../common/utils/business-date.util';
import { OutletHours, dayTypeFor, workWindow } from '../../common/utils/work-hours.util';

/** Istirahat seperti tersimpan, beserta absennya. */
export interface BreakForLate {
  startBreak: Date;
  endBreak: Date | null;
}

/**
 * Akhir istirahat untuk menghitung terlambat. Belum menekan selesai istirahat = dianggap masih
 * istirahat: sampai absen pulang, atau (bila tidak absen pulang) sampai jam tutup cabang hari itu,
 * atau sampai sekarang untuk hari yang masih berjalan.
 */
export function effectiveBreakEnd(
  brk: BreakForLate,
  clockOut: Date | null,
  ymd: string,
  outlet: OutletHours,
  holidays: Set<string>,
  now: Date,
): Date {
  if (brk.endBreak) return brk.endBreak;
  if (clockOut) return clockOut;
  const close = businessDateTime(ymd, workWindow(outlet, dayTypeFor(ymd, holidays)).end);
  // Jam tutup lewat tengah malam
  const closeAt = close.getTime() <= brk.startBreak.getTime() ? new Date(close.getTime() + 86_400_000) : close;
  return now.getTime() < closeAt.getTime() ? now : closeAt;
}

/** Menit terlambat kembali: lama istirahat dikurangi durasi istirahat cabang. */
export function breakLateMinutes(start: Date, end: Date, limitMins: number) {
  const total = Math.round((end.getTime() - start.getTime()) / 60_000);
  return Math.max(0, total - limitMins);
}
