import { PrismaService } from '../../prisma/prisma.service';
import type { ManualDay } from '../../modules/payroll/payroll.calculator';
import { toDateOnly } from './business-date.util';

/** Tanggal mulai hitung absensi otomatis (YYYY-MM-DD) atau null bila semua otomatis. */
export async function attendanceAutoStart(prisma: PrismaService): Promise<string | null> {
  const row = await prisma.payrollSetting.findUnique({ where: { id: 'default' }, select: { attendanceAutoStart: true } });
  return row?.attendanceAutoStart ? row.attendanceAutoStart.toISOString().slice(0, 10) : null;
}

/** Isian manual yang berlaku: beralasan (tanggal mana pun) atau sebelum tanggal mulai hitung otomatis. */
export const activeManualDays = (autoStart: string | null) => ({
  OR: [{ reason: { not: null } }, ...(autoStart ? [{ date: { lt: toDateOnly(autoStart) } }] : [])],
});

/** Tanggal mulai + isian manual yang berlaku per karyawan dalam rentang. */
export async function manualDaysFor(prisma: PrismaService, employeeIds: string[], from: string, to: string) {
  const autoStart = await attendanceAutoStart(prisma);
  const byEmployee = new Map<string, ManualDay[]>();
  if (employeeIds.length === 0) return { autoStart, byEmployee };
  const rows = await prisma.manualAttendanceDay.findMany({
    where: { employeeId: { in: employeeIds }, date: { gte: toDateOnly(from), lte: toDateOnly(to) }, ...activeManualDays(autoStart) },
    select: { reason: true, employeeId: true, date: true, kind: true, lateMinutes: true, breakStart: true, breakEnd: true, employee: { select: { outlet: { select: { breakLimitMins: true } } } } },
  });
  for (const r of rows) {
    const list = byEmployee.get(r.employeeId) ?? [];
    const breakLateMinutes =
      r.breakStart && r.breakEnd ? Math.max(0, manualBreakMinutes(r.breakStart, r.breakEnd) - (r.employee.outlet?.breakLimitMins ?? 60)) : null;
    list.push({ date: r.date.toISOString().slice(0, 10), kind: r.kind, lateMinutes: r.lateMinutes, breakLateMinutes, override: r.reason !== null });
    byEmployee.set(r.employeeId, list);
  }
  return { autoStart, byEmployee };
}

/** Lama istirahat dari jam HH:mm; selesai lebih awal dari mulai = lewat tengah malam. */
export function manualBreakMinutes(start: string, end: string) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const d = toMin(end) - toMin(start);
  return d > 0 ? d : d + 1440;
}
