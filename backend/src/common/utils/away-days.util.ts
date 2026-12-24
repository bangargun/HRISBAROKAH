import { RequestStatus, RequestType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, businessDateString, businessDateTime, toDateOnly } from './business-date.util';

const LEAVE_TYPES = [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF];

/** Hari off, cuti, izin, dan sakit yang disetujui dalam rentang, sebagai "karyawan|YYYY-MM-DD". */
export async function awayDays(prisma: PrismaService, employeeIds: string[], from: string, to: string): Promise<Set<string>> {
  const rows = await prisma.employeeRequest.findMany({
    where: {
      employeeId: { in: employeeIds },
      status: RequestStatus.APPROVED,
      type: { in: LEAVE_TYPES },
      startDate: { lte: businessDateTime(to, '23:59') },
      OR: [{ endDate: { gte: toDateOnly(from) } }, { endDate: null, startDate: { gte: toDateOnly(from) } }],
    },
    select: { employeeId: true, startDate: true, endDate: true },
  });
  const out = new Set<string>();
  for (const r of rows) {
    if (!r.startDate) continue;
    const start = businessDateString(r.startDate);
    const end = businessDateString(r.endDate ?? r.startDate);
    for (let d = start < from ? from : start; d <= end && d <= to; d = addDays(d, 1)) out.add(`${r.employeeId}|${d}`);
  }
  return out;
}
