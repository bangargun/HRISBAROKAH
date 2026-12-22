import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, businessDateString } from '../../common/utils/business-date.util';
import { payrollMonthOf, payrollPeriod } from '../payroll/payroll.calculator';

/** Tanggal-tanggal satu periode gaji cabang (YYYY-MM). Tanpa bulan: periode yang sedang berjalan. */
export async function periodDays(prisma: PrismaService, outletId: string, month?: string) {
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Bulan harus berformat YYYY-MM');
  const outlet = await prisma.outlet.findUnique({ where: { id: outletId }, select: { payrollCutoffDay: true } });
  if (!outlet) throw new BadRequestException('Cabang tidak ditemukan');
  const running = payrollMonthOf(businessDateString(), outlet.payrollCutoffDay);
  const [y, m] = month ? month.split('-').map(Number) : [running.year, running.month];
  const { start, end } = payrollPeriod(y, m, outlet.payrollCutoffDay);
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return { month: `${y}-${String(m).padStart(2, '0')}`, days };
}
