import { PrismaService } from '../../prisma/prisma.service';
import type { ManualDay } from '../../modules/payroll/payroll.calculator';
import { toDateOnly } from './business-date.util';

/** Tanggal mulai hitung absensi otomatis (YYYY-MM-DD) atau null bila semua otomatis. */
export async function attendanceAutoStart(prisma: PrismaService): Promise<string | null> {
  const row = await prisma.payrollSetting.findUnique({ where: { id: 'default' }, select: { attendanceAutoStart: true } });
  return row?.attendanceAutoStart ? row.attendanceAutoStart.toISOString().slice(0, 10) : null;
}

/** Tanggal mulai + isian manual per karyawan dalam rentang (hanya yang sebelum tanggal mulai). */
export async function manualDaysFor(prisma: PrismaService, employeeIds: string[], from: string, to: string) {
  const autoStart = await attendanceAutoStart(prisma);
  const byEmployee = new Map<string, ManualDay[]>();
  if (!autoStart || from >= autoStart || employeeIds.length === 0) return { autoStart, byEmployee };
  const rows = await prisma.manualAttendanceDay.findMany({
    where: { employeeId: { in: employeeIds }, date: { gte: toDateOnly(from), lte: toDateOnly(to), lt: toDateOnly(autoStart) } },
    select: { employeeId: true, date: true, kind: true, lateMinutes: true },
  });
  for (const r of rows) {
    const list = byEmployee.get(r.employeeId) ?? [];
    list.push({ date: r.date.toISOString().slice(0, 10), kind: r.kind, lateMinutes: r.lateMinutes });
    byEmployee.set(r.employeeId, list);
  }
  return { autoStart, byEmployee };
}
