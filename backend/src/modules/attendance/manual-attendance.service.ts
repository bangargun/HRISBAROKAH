import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ManualDayKind, OutletKind, PayrollStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, OutletFilter, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';
import { businessDateString, businessDateTime, monthDateRange, toDateOnly } from '../../common/utils/business-date.util';
import { BreakRecapService, hhmm, type DayBreak } from '../breaks/break-recap.service';
import { periodDays } from './period-days.util';
import { AttendanceService } from './attendance.service';
import { SaveManualDaysDto, SaveTodayDto } from './manual-attendance.dto';

const ymd = (d: Date) => d.toISOString().slice(0, 10);

const FIELDS = { employeeId: true, kind: true, lateMinutes: true, breakStart: true, breakEnd: true, skipBreakHours: true, clockIn: true, clockOut: true, reason: true } as const;

/** Isian absensi manual HR: tanggal sebelum absensi otomatis, atau hari yang sudah lewat dengan alasan. */
@Injectable()
export class ManualAttendanceService {
  constructor(
    private prisma: PrismaService,
    private breakRecap: BreakRecapService,
    private attendance: AttendanceService,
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

  /**
   * Hari ini masih berjalan, jadi yang diubah absennya sendiri, bukan isian pengganti: kru tetap bisa
   * istirahat dan absen pulang sesudahnya. Jam yang tidak diubah dibiarkan persis seperti saat diabsen.
   */
  async saveToday(actor: AuthUser, dto: SaveTodayDto) {
    const date = businessDateString();
    if (dto.date !== date) throw new BadRequestException('Tanggal sudah berganti. Muat ulang, lalu ubah lewat isian manual');
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, outletId: true, joinDate: true, officeWorkStart: true, user: { select: { role: true } } },
    });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    assertOutletAccess(actor, employee.outletId, 'Anda tidak punya izin untuk cabang karyawan ini');
    if (date < ymd(employee.joinDate)) throw new BadRequestException('Karyawan belum bergabung pada tanggal ini');
    if ((await this.lockedDates([employee.id], [date])).size) throw new BadRequestException('Gaji periode tanggal ini sudah final; absen tidak bisa diubah');
    const workingOutlet = await this.attendance.workingOutletToday(employee.id, date);

    await this.prisma.$transaction(async (tx) => {
      // Kunci yang sama dengan absen tablet dan HP
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employee.id}))`;
      const row = await tx.attendance.findFirst({ where: { employeeId: employee.id, date: toDateOnly(date) }, include: { outlet: true, breaks: true } });
      const outlet = row?.outlet ?? workingOutlet;
      const breakOf = new Map(row?.breaks.map((b) => [b.id, b]));
      const sent = dto.breaks.flatMap((b) => b.id ?? []);
      // Yang sudah tercatat tidak boleh hilang karena formulir dibuka sebelum kru menekan tombolnya
      const lost = (row?.clockOutTime && !dto.clockOut) || dto.breaks.some((b) => b.id && breakOf.get(b.id)?.endBreak && !b.end);
      if (lost || sent.length !== breakOf.size || new Set(sent).size !== sent.length || sent.some((id) => !breakOf.has(id)))
        throw new ConflictException('Absen karyawan ini baru saja berubah. Muat ulang, lalu coba lagi');

      const at = (time: string, before?: Date | null) => (before && hhmm(before) === time ? before : businessDateTime(date, time));
      const clockIn = at(dto.clockIn, row?.clockInTime);
      const clockOut = dto.clockOut ? at(dto.clockOut, row?.clockOutTime) : null;
      const breaks = dto.breaks
        .map((b) => {
          const old = b.id ? breakOf.get(b.id)! : null;
          return { old, start: at(b.start, old?.startBreak), end: b.end ? at(b.end, old?.endBreak) : null };
        })
        .sort((x, y) => x.start.getTime() - y.start.getTime());

      const now = new Date();
      if ([clockIn, clockOut, ...breaks.flatMap((b) => [b.start, b.end])].some((t) => t && t > now)) throw new BadRequestException('Jam belum lewat. Isi jam yang sudah terjadi saja');
      if (clockOut && clockOut <= clockIn) throw new BadRequestException('Jam pulang harus sesudah jam masuk');
      let free = clockIn;
      breaks.forEach((b, i) => {
        if (b.start < free) throw new BadRequestException(i ? 'Jam istirahat saling bertumpuk' : 'Istirahat harus sesudah jam masuk');
        if (!b.end && (clockOut || i < breaks.length - 1)) throw new BadRequestException('Isi jam selesai istirahat');
        if (b.end && b.end <= b.start) throw new BadRequestException('Jam selesai istirahat harus sesudah jam mulai');
        if (clockOut && b.end! > clockOut) throw new BadRequestException('Istirahat harus selesai sebelum jam pulang');
        free = b.end ?? b.start;
      });

      const times = (from?: Date | null, to?: Date | null) => `${from ? hhmm(from) : 'kosong'}-${to ? hhmm(to) : 'kosong'}`;
      const note = `Koreksi presensi oleh ${actor.username}: ${times(row?.clockInTime, row?.clockOutTime)} jadi ${times(clockIn, clockOut)}, ${dto.reason}`;
      const data = {
        clockInTime: clockIn,
        clockOutTime: clockOut,
        notes: [row?.notes, note].filter(Boolean).join(' | '),
        ...(clockIn !== row?.clockInTime &&
          (outlet.kind === OutletKind.KANTOR
            ? await this.attendance.officePunctuality({ id: employee.id, officeWorkStart: employee.officeWorkStart, role: employee.user.role }, date, clockIn)
            : await this.attendance.punctuality(employee.id, outlet, toDateOnly(date), clockIn))),
      };
      const { id: attendanceId } = row
        ? await tx.attendance.update({ where: { id: row.id }, data })
        : await tx.attendance.create({ data: { ...data, employeeId: employee.id, outletId: outlet.id, date: toDateOnly(date), isGuest: outlet.id !== employee.outletId } });
      for (const b of breaks) {
        if (b.old && b.start === b.old.startBreak && b.end === b.old.endBreak) continue;
        const fields = { ...this.breakRecap.fields(b.start, b.end, outlet.breakLimitMins), editedById: actor.id, editedAt: now, editNote: dto.reason };
        if (b.old) await tx.attendanceBreak.update({ where: { id: b.old.id }, data: fields });
        else {
          await tx.attendanceBreak.create({ data: { attendanceId, ...fields } });
          // Sama dengan tablet: ternyata istirahat, lembur tanpa istirahat yang belum dibayar batal
          await tx.breakSkipOrder.deleteMany({ where: { employeeId: employee.id, date: toDateOnly(date), paidAt: null } });
        }
      }
    });
    return { ok: true };
  }

  /** Tanggal per karyawan yang gajinya sudah final (tidak boleh diubah lagi). */
  private async lockedDates(employeeIds: string[], dates: string[]) {
    const out = new Map<string, string[]>();
    if (!employeeIds.length || !dates.length) return out;
    const finals = await this.prisma.payroll.findMany({
      where: { employeeId: { in: employeeIds }, status: PayrollStatus.FINALIZED },
      select: { employeeId: true, periodStart: true, periodEnd: true },
    });
    for (const p of finals) {
      const hit = dates.filter((d) => d >= ymd(p.periodStart) && d <= ymd(p.periodEnd));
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
