import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDateString, toDateOnly } from '../../common/utils/business-date.util';
import { skipBreaksBetween } from './break-skip.util';
import { PayrollService } from '../payroll/payroll.service';
import { BreakRosterService } from './break-roster.service';

/**
 * Perintah tidak mengambil istirahat (keputusan pemilik 16 Desember 2026): kru yang diperintah dapat
 * lembur per jam (Aturan Gaji: skipBreakPerHour) yang dibayar tunai oleh kasir, tidak masuk gaji.
 * Kru itu dikeluarkan dari giliran istirahat hari itu; bila tetap mulai istirahat, perintah yang
 * belum dibayar batal.
 */
@Injectable()
export class BreakSkipService {
  constructor(
    private prisma: PrismaService,
    private payroll: PayrollService,
    private roster: BreakRosterService,
  ) {}

  /** Kru yang masuk hari ini di cabang, beserta perintah dan status bayarnya. */
  async today(outletId: string) {
    const day = businessDateString();
    const date = toDateOnly(day);
    const [outlet, rules, rows, orders] = await Promise.all([
      this.prisma.outlet.findUnique({ where: { id: outletId }, select: { breakLimitMins: true } }),
      this.payroll.rulesFor(outletId),
      this.prisma.attendance.findMany({
        where: { outletId, date, clockInTime: { not: null } },
        select: {
          employeeId: true,
          clockOutTime: true,
          _count: { select: { breaks: true } },
          employee: { select: { fullName: true, position: { select: { title: true } } } },
        },
      }),
      this.prisma.breakSkipOrder.findMany({ where: { outletId, date }, include: { employee: { select: { fullName: true } } } }),
    ]);
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    const orderOf = new Map(orders.map((o) => [o.employeeId, o]));
    const view = (o: (typeof orders)[number]) => ({
      employeeId: o.employeeId,
      fullName: o.employee.fullName,
      hours: o.hours,
      amount: Number(o.amount),
      orderedByName: o.orderedByName,
      paidAt: o.paidAt,
      paidByName: o.paidByName,
    });
    return {
      date: day,
      ratePerHour: rules.skipBreakPerHour ?? 0,
      // Jam bawaan = jatah istirahat cabang, dibulatkan ke atas per jam
      defaultHours: Math.max(1, Math.ceil(outlet.breakLimitMins / 60)),
      crew: rows
        .map((r) => ({
          employeeId: r.employeeId,
          fullName: r.employee.fullName,
          position: r.employee.position?.title ?? '-',
          hadBreak: r._count.breaks > 0,
          clockedOut: !!r.clockOutTime,
          order: orderOf.has(r.employeeId) ? view(orderOf.get(r.employeeId)!) : null,
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')),
      orders: orders.map(view).sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')),
    };
  }

  async order(outletId: string, employeeId: string, hours: number, byName: string) {
    const day = businessDateString();
    const date = toDateOnly(day);
    const rate = (await this.payroll.rulesFor(outletId)).skipBreakPerHour ?? 0;
    if (rate <= 0) throw new BadRequestException('Lembur tanpa istirahat tidak berlaku di cabang ini (Aturan Gaji = 0)');
    const att = await this.prisma.attendance.findFirst({
      where: { outletId, employeeId, date, clockInTime: { not: null } },
      select: { _count: { select: { breaks: true } } },
    });
    if (!att) throw new BadRequestException('Kru belum absen masuk hari ini di cabang ini');
    if (att._count.breaks > 0) throw new BadRequestException('Kru sudah mulai istirahat hari ini');
    const existing = await this.prisma.breakSkipOrder.findUnique({ where: { employeeId_date: { employeeId, date } } });
    if (existing?.paidAt) throw new ConflictException('Lembur kru ini sudah dibayar kasir, tidak bisa diubah');
    const data = { hours, amount: rate * hours, orderedByName: byName };
    await this.prisma.breakSkipOrder.upsert({
      where: { employeeId_date: { employeeId, date } },
      create: { outletId, employeeId, date, ...data },
      update: data,
    });
    // Giliran istirahatnya dilepas (tidak ada sesi, tidak ada istirahat otomatis)
    await this.roster.syncFor(outletId, day);
    return this.today(outletId);
  }

  async cancel(outletId: string, employeeId: string) {
    const day = businessDateString();
    const order = await this.prisma.breakSkipOrder.findUnique({ where: { employeeId_date: { employeeId, date: toDateOnly(day) } } });
    if (!order || order.outletId !== outletId) throw new NotFoundException('Perintah tidak ditemukan');
    if (order.paidAt) throw new ConflictException('Lembur kru ini sudah dibayar kasir, tidak bisa dibatalkan');
    await this.prisma.breakSkipOrder.delete({ where: { id: order.id } });
    await this.roster.syncFor(outletId, day);
    return this.today(outletId);
  }

  async pay(outletId: string, employeeId: string, byName: string) {
    const date = toDateOnly(businessDateString());
    const res = await this.prisma.breakSkipOrder.updateMany({
      where: { outletId, employeeId, date, paidAt: null },
      data: { paidAt: new Date(), paidByName: byName },
    });
    if (res.count === 0) throw new ConflictException('Tidak ada lembur yang belum dibayar untuk kru ini hari ini');
    return this.today(outletId);
  }

  between(where: { outletId?: string; employeeId?: string }, from: string, to: string) {
    return skipBreaksBetween(this.prisma, (id) => this.payroll.rulesFor(id).then((r) => r.skipBreakPerHour ?? 0), where, from, to);
  }
}
