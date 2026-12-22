import { PrismaService } from '../../prisma/prisma.service';
import { toDateOnly } from '../../common/utils/business-date.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Lembur tanpa istirahat dalam rentang tanggal (inklusif) per cabang: perintah tablet dan isian manual
 * yang berlaku, untuk rekap HR dan rincian kru.
 */
export async function skipBreaksBetween(
  prisma: PrismaService,
  rateFor: (outletId: string) => Promise<number>,
  where: { outletId?: string; employeeId?: string },
  from: string,
  to: string,
) {
  const range = { gte: toDateOnly(from), lte: toDateOnly(to) };
  const [orders, autoStart] = await Promise.all([
    prisma.breakSkipOrder.findMany({
      where: { ...where, date: range },
      include: { employee: { select: { fullName: true } } },
    }),
    attendanceAutoStart(prisma),
  ]);
  const ordered = new Set(orders.map((o) => `${o.employeeId}|${ymd(o.date)}`));
  const manual = (
    await prisma.manualAttendanceDay.findMany({
      where: {
        ...(where.employeeId && { employeeId: where.employeeId }),
        ...(where.outletId && { employee: { outletId: where.outletId } }),
        date: range,
        skipBreakHours: { not: null },
        ...activeManualDays(autoStart),
      },
      include: { employee: { select: { fullName: true, outletId: true } } },
    })
    // Perintah tablet di hari yang sama sudah mencatat lembur itu
  ).filter((m) => !ordered.has(`${m.employeeId}|${ymd(m.date)}`));
  const rates = new Map<string, number>();
  const rateOf = async (outletId: string) => {
    if (!rates.has(outletId)) rates.set(outletId, await rateFor(outletId));
    return rates.get(outletId)!;
  };
  const rows = [
    ...orders.map((o) => ({
      employeeId: o.employeeId,
      fullName: o.employee.fullName,
      date: ymd(o.date),
      hours: o.hours,
      amount: Number(o.amount),
      orderedByName: o.orderedByName as string | null,
      paidAt: o.paidAt,
      paidByName: o.paidByName,
      manual: false,
    })),
    ...(await Promise.all(
      manual.map(async (m) => ({
        employeeId: m.employeeId,
        fullName: m.employee.fullName,
        date: ymd(m.date),
        hours: m.skipBreakHours!,
        amount: m.employee.outletId ? (await rateOf(m.employee.outletId)) * m.skipBreakHours! : 0,
        orderedByName: null,
        paidAt: null,
        paidByName: null,
        manual: true,
      })),
    )),
  ];
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.fullName.localeCompare(b.fullName, 'id'));
}
