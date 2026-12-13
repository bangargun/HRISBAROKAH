import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ExitStatus, OutletKind, RequestStatus, RequestType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { payrollPeriod } from '../payroll/payroll.calculator';

const LEAVE_TYPES = [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF];

/**
 * Jadwal bawaan cabang resto: setiap kru aktif dijadwalkan masuk dari besok sampai akhir periode
 * gaji cabangnya, kecuali tanggal dengan pengajuan disetujui. Mulai besok agar kru yang sudah libur
 * hari ini tidak mendadak dihitung alpa. Tidak mengisi mundur; aman diulang.
 */
@Injectable()
export class ScheduleFillService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduleFillService.name);
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 60 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    try {
      await this.fill();
    } catch (err) {
      this.logger.warn(`Isi jadwal otomatis gagal: ${(err as Error).message}`);
    }
  }

  /** Mengisi jadwal yang belum ada; mengembalikan jumlah baris baru per pemanggilan. */
  async fill(outletId?: string, today = businessDateString()) {
    const start = addDays(today, 1);
    const outlets = await this.prisma.outlet.findMany({
      where: { kind: OutletKind.RESTO, isActive: true, ...(outletId && { id: outletId }) },
      select: { id: true, payrollCutoffDay: true },
    });
    let created = 0;
    for (const outlet of outlets) {
      const [y, m] = today.split('-').map(Number);
      let period = payrollPeriod(y, m, outlet.payrollCutoffDay);
      if (start > period.end) period = payrollPeriod(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, outlet.payrollCutoffDay);
      const end = period.end;

      const employees = await this.prisma.employeeProfile.findMany({
        where: { outletId: outlet.id, user: { isActive: true }, joinDate: { lte: businessDateTime(end, '23:59') } },
        select: {
          id: true,
          joinDate: true,
          exits: { where: { status: { not: ExitStatus.CANCELLED } }, orderBy: { lastWorkingDate: 'asc' }, take: 1, select: { lastWorkingDate: true } },
        },
      });
      if (!employees.length) continue;
      const leaves = await this.prisma.employeeRequest.findMany({
        where: {
          employeeId: { in: employees.map((e) => e.id) },
          status: RequestStatus.APPROVED,
          type: { in: LEAVE_TYPES },
          startDate: { lte: businessDateTime(end, '23:59') },
          OR: [{ endDate: { gte: toDateOnly(start) } }, { endDate: null }],
        },
        select: { employeeId: true, startDate: true, endDate: true },
      });

      const rows: { employeeId: string; date: Date }[] = [];
      for (const e of employees) {
        const from = businessDateString(e.joinDate) > start ? businessDateString(e.joinDate) : start;
        const lastDay = e.exits[0] ? e.exits[0].lastWorkingDate.toISOString().slice(0, 10) : end;
        const until = lastDay < end ? lastDay : end;
        const away = leaves
          .filter((l) => l.employeeId === e.id && l.startDate)
          .map((l) => [businessDateString(l.startDate!), businessDateString(l.endDate ?? l.startDate!)]);
        for (let d = from; d <= until; d = addDays(d, 1)) {
          if (!away.some(([s, t]) => d >= s && d <= t)) rows.push({ employeeId: e.id, date: toDateOnly(d) });
        }
      }
      if (rows.length) created += (await this.prisma.shiftSchedule.createMany({ data: rows, skipDuplicates: true })).count;
    }
    return { created };
  }
}
