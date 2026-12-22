import { BadRequestException, Injectable } from '@nestjs/common';
import { ManualDayKind, PayrollStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, OutletFilter, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';
import { businessDateString, monthDateRange, toDateOnly } from '../../common/utils/business-date.util';
import { BreakRecapService, type DayBreak } from '../breaks/break-recap.service';
import { payrollPeriod } from '../payroll/payroll.calculator';
import { periodDays } from './period-days.util';
import { SaveManualDaysDto } from './manual-attendance.dto';

const ymd = (d: Date) => d.toISOString().slice(0, 10);

const FIELDS = { employeeId: true, kind: true, lateMinutes: true, breakStart: true, breakEnd: true, skipBreakHours: true, clockIn: true, clockOut: true, reason: true } as const;

/** Isian absensi manual HR: tanggal sebelum absensi otomatis, atau hari yang sudah lewat dengan alasan. */
@Injectable()
export class ManualAttendanceService {
  constructor(
    private prisma: PrismaService,
    private breakRecap: BreakRecapService,
  ) {}

  async setAutoStart(actorId: string, date: string | null) {
    await this.prisma.payrollSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default', attendanceAutoStart: date ? toDateOnly(date) : null, updatedById: actorId },
      update: { attendanceAutoStart: date ? toDateOnly(date) : null, updatedById: actorId },
    });
    return { autoStart: date };
  }

  /** Tabel satu cabang satu bulan (atau satu periode gaji bila byPeriod): tanggal sebelum tanggal mulai, karyawan, isian yang berlaku, dan tanggal terkunci (gaji final). */
  async grid(actor: AuthUser, outletId: string, month?: string, byPeriod = false) {
    if (!outletId) throw new BadRequestException('Pilih cabang');
    assertOutletAccess(actor, outletId, 'Anda tidak punya izin untuk cabang ini');
    const autoStart = await attendanceAutoStart(this.prisma);
    const { days: monthDays } = byPeriod ? await periodDays(this.prisma, outletId, month) : this.monthDays(month);
    const days = autoStart ? monthDays.filter((d) => d < autoStart) : [];
    const employees = await this.prisma.employeeProfile.findMany({
      where: {
        outletId,
        OR: [{ user: { isActive: true } }, { manualDays: { some: { date: { gte: toDateOnly(monthDays[0]), lte: toDateOnly(monthDays[monthDays.length - 1]) } } } }],
      },
      select: { id: true, fullName: true, joinDate: true, position: { select: { title: true } } },
      orderBy: { fullName: 'asc' },
    });
    const ids = employees.map((e) => e.id);
    const entries = monthDays.length
      ? await this.prisma.manualAttendanceDay.findMany({
          where: { employeeId: { in: ids }, date: { gte: toDateOnly(monthDays[0]), lte: toDateOnly(monthDays[monthDays.length - 1]) }, ...activeManualDays(autoStart) },
          select: { ...FIELDS, date: true, updatedAt: true, enteredBy: { select: { username: true } } },
        })
      : [];
    const locked = await this.lockedDates(ids, monthDays);
    return {
      autoStart,
      days,
      employees: employees.map((e) => ({ id: e.id, fullName: e.fullName, joinDate: ymd(e.joinDate), position: e.position?.title ?? null, lockedDates: locked.get(e.id) ?? [] })),
      entries: entries.map(({ enteredBy, ...x }) => ({ ...x, date: ymd(x.date), enteredBy: enteredBy.username })),
    };
  }

  /** Isian satu tanggal (Presensi Harian); hanya yang berlaku, dengan istirahat dan dendanya. */
  async day(outletId: OutletFilter, date: string) {
    const autoStart = await attendanceAutoStart(this.prisma);
    const rows = await this.prisma.manualAttendanceDay.findMany({
      where: { date: toDateOnly(date), ...(outletId && { employee: { outletId } }), ...activeManualDays(autoStart) },
      select: { ...FIELDS, employee: { select: { outletId: true, outlet: { select: { breakLimitMins: true } } } } },
    });
    const fines = new Map<string, DayBreak>();
    for (const id of new Set(rows.filter((r) => r.breakStart).map((r) => r.employee.outletId))) {
      for (const [k, v] of await this.breakRecap.dayFines(id, date, date)) fines.set(k, v);
    }
    return { autoStart, entries: rows.map(({ employee, ...r }) => ({ ...r, breakLimitMins: employee.outlet.breakLimitMins, breakDay: fines.get(`${r.employeeId}|${date}`) ?? null })) };
  }

  async save(actor: AuthUser, dto: SaveManualDaysDto) {
    assertOutletAccess(actor, dto.outletId, 'Anda tidak punya izin untuk cabang ini');
    const autoStart = await attendanceAutoStart(this.prisma);
    const today = businessDateString();
    const ids = [...new Set(dto.entries.map((e) => e.employeeId))];
    const employees = await this.prisma.employeeProfile.findMany({ where: { id: { in: ids }, outletId: dto.outletId }, select: { id: true, joinDate: true } });
    const joinOf = new Map(employees.map((e) => [e.id, ymd(e.joinDate)]));
    const dates = [...new Set(dto.entries.map((e) => e.date))].sort();
    const locked = await this.lockedDates(ids, dates);
    for (const e of dto.entries) {
      if (!joinOf.has(e.employeeId)) throw new BadRequestException('Karyawan bukan dari cabang ini');
      if (e.date >= today) throw new BadRequestException('Isian manual hanya untuk tanggal yang sudah lewat');
      if (e.kind && !e.reason && (!autoStart || e.date >= autoStart)) throw new BadRequestException('Pilih alasan diisi manual');
      if ((e.clockIn || e.clockOut) && e.kind !== ManualDayKind.HADIR && e.kind !== ManualDayKind.TELAT)
        throw new BadRequestException('Jam masuk dan pulang hanya untuk hari Hadir atau Telat');
      if (e.date < joinOf.get(e.employeeId)!) throw new BadRequestException(`Tanggal ${e.date} sebelum karyawan bergabung`);
      if (locked.get(e.employeeId)?.includes(e.date)) throw new BadRequestException(`Gaji periode tanggal ${e.date} sudah final; isian tidak bisa diubah`);
      if (e.kind === ManualDayKind.TELAT && !e.lateMinutes) throw new BadRequestException('Isi menit telat');
      if (!e.breakStart !== !e.breakEnd) throw new BadRequestException('Isi jam mulai dan selesai istirahat');
      if (e.breakStart && e.breakStart === e.breakEnd) throw new BadRequestException('Jam mulai dan selesai istirahat tidak boleh sama');
      if (e.breakStart && e.kind !== ManualDayKind.HADIR && e.kind !== ManualDayKind.TELAT)
        throw new BadRequestException('Jam istirahat hanya untuk hari Hadir atau Telat');
      if (e.skipBreakHours && e.kind !== ManualDayKind.HADIR && e.kind !== ManualDayKind.TELAT)
        throw new BadRequestException('Lembur tanpa istirahat hanya untuk hari Hadir atau Telat');
      if (e.skipBreakHours && e.breakStart) throw new BadRequestException('Hari tanpa istirahat tidak boleh punya jam istirahat');
    }
    await this.prisma.$transaction(
      dto.entries.map((e) => {
        const where = { employeeId_date: { employeeId: e.employeeId, date: toDateOnly(e.date) } };
        if (!e.kind) return this.prisma.manualAttendanceDay.deleteMany({ where: { employeeId: e.employeeId, date: toDateOnly(e.date) } });
        const data = {
          kind: e.kind,
          lateMinutes: e.kind === ManualDayKind.TELAT ? e.lateMinutes! : 0,
          breakStart: e.breakStart || null,
          breakEnd: e.breakEnd || null,
          skipBreakHours: e.skipBreakHours || null,
          clockIn: e.clockIn || null,
          clockOut: e.clockOut || null,
          reason: e.reason || null,
          enteredById: actor.id,
        };
        return this.prisma.manualAttendanceDay.upsert({ where, create: { employeeId: e.employeeId, date: toDateOnly(e.date), ...data }, update: data });
      }),
    );
    return { saved: dto.entries.length };
  }

  /** Tanggal per karyawan yang gajinya sudah final (tidak boleh diubah lagi). */
  private async lockedDates(employeeIds: string[], dates: string[]) {
    const out = new Map<string, string[]>();
    if (!employeeIds.length || !dates.length) return out;
    const finals = await this.prisma.payroll.findMany({
      where: { employeeId: { in: employeeIds }, status: PayrollStatus.FINALIZED },
      select: { employeeId: true, periodYear: true, periodMonth: true, outlet: { select: { payrollCutoffDay: true } } },
    });
    for (const p of finals) {
      const period = payrollPeriod(p.periodYear, p.periodMonth, p.outlet.payrollCutoffDay);
      const hit = dates.filter((d) => d >= period.start && d <= period.end);
      if (hit.length) out.set(p.employeeId, [...(out.get(p.employeeId) ?? []), ...hit]);
    }
    return out;
  }

  private monthDays(month?: string) {
    const m = (month && /^\d{4}-\d{2}$/.test(month) ? month : businessDateString().slice(0, 7)).split('-').map(Number);
    if (m[1] < 1 || m[1] > 12) throw new BadRequestException('Bulan tidak valid');
    const { first, last } = monthDateRange(m[0], m[1]);
    const days: string[] = [];
    for (let t = first.getTime(); t <= last.getTime(); t += 86_400_000) days.push(ymd(new Date(t)));
    return { days };
  }
}
