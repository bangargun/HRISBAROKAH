import { BreakRecapService, type DayBreak } from '../breaks/break-recap.service';
import { BadRequestException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BreakRosterService } from '../breaks/break-roster.service';
import type { OutletFilter } from '../../common/utils/outlet-scope.util';
import { AttendanceSource, AttendanceStatus, FaceCheckKind, OutletKind, Prisma, RequestStatus, RequestType, UserRole } from '@prisma/client';
import { classifyDays, withManualDays } from '../payroll/payroll.calculator';
import { periodDays } from './period-days.util';
import { manualDaysFor } from '../../common/utils/manual-attendance.util';
import { FaceEnrollmentService } from '../face/face-enrollment.service';
import { OfficeClockDto } from './attendance.dto';
import { OPEN_ATTENDANCE_MAX_MS } from '../kiosk/kiosk.rules';
import { worksRestoDays } from '../../common/utils/office-days.util';
import { OutletHours, dayTypeFor, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';
import {
  businessDateString,
  businessDateTime,
  addDays,
  businessToday,
  monthDateRange,
  parseDateParam,
  toDateOnly,
} from '../../common/utils/business-date.util';

// Toleransi terlambat dalam menit (menit terlambat tetap dicatat apa adanya)
const LATE_GRACE_MINUTES = Math.max(0, Number(process.env.LATE_GRACE_MINUTES ?? 0) || 0);

/** Menit terlambat dari jam mulai kerja `startTime` pada tanggal bisnis `ymd` sampai `at`. */
function lateness(ymd: string, startTime: string, at: Date) {
  const lateMinutes = Math.max(0, Math.floor((at.getTime() - businessDateTime(ymd, startTime).getTime()) / 60_000));
  return { lateMinutes, status: lateMinutes > LATE_GRACE_MINUTES ? AttendanceStatus.LATE : AttendanceStatus.PRESENT };
}

/** Jumlah orang per status pada satu hari (hadir termasuk yang telat). */
export interface DayCounts {
  present: number;
  late: number;
  absent: number;
  leave: number;
  off: number;
}

// Foto tiap aktivitas (masuk, mulai/selesai istirahat, pulang) dari tablet dan HP kru, untuk cek kecurangan
const ACTIVITY_PHOTOS = {
  where: { photoPath: { not: null } },
  select: { type: true, effectiveTime: true, photoPath: true, status: true },
  orderBy: { effectiveTime: 'asc' },
} satisfies Prisma.Attendance$eventsArgs;

/** Data karyawan yang dibutuhkan layar presensi; NIK KTP, alamat, dan rekening tidak ikut dikirim. */
const ROSTER_FIELDS = {
  id: true,
  fullName: true,
  nik: true,
  officeWorkStart: true,
  officeWorkEnd: true,
  user: { select: { role: true, isActive: true } },
  outlet: { select: { id: true, name: true, kind: true } },
  position: { select: { title: true } },
} satisfies Prisma.EmployeeProfileSelect;

@Injectable()
export class AttendanceService {
  constructor(
    private prisma: PrismaService,
    private roster: BreakRosterService,
    private faceEnrollment: FaceEnrollmentService,
    private breakRecap: BreakRecapService,
  ) {}

  /** Tempelkan rincian istirahat per hari (breakDay) ke absen, memakai aturan cabang absen masing-masing. */
  private async withBreakDay<T extends { outletId: string; employeeId: string; date: Date }>(rows: T[], from: string, to: string) {
    const maps = new Map<string, Map<string, DayBreak>>();
    for (const outletId of new Set(rows.map((r) => r.outletId))) maps.set(outletId, await this.breakRecap.dayFines(outletId, from, to));
    return rows.map((r) => ({ ...r, breakDay: maps.get(r.outletId)!.get(`${r.employeeId}|${r.date.toISOString().slice(0, 10)}`) ?? null }));
  }

  // ---------- Absen HP staf Kantor ----------

  /** Staf cabang Kantor (aktif) milik akun ini; selain itu absen HP tetap ditutup. */
  private async officeProfile(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      include: { outlet: true, user: { select: { isActive: true, role: true } } },
    });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    if (profile.outlet.kind !== OutletKind.KANTOR || !profile.user.isActive) {
      throw new GoneException('Absen hanya lewat tablet cabang');
    }
    return profile;
  }

  /**
   * Hari kerja staf Kantor: Senin-Sabtu dan bukan tanggal merah keagamaan. Yang mengikuti hari resto
   * masuk setiap hari kecuali off yang disetujui.
   */
  private async isOfficeWorkday(employeeId: string, role: UserRole, ymd: string) {
    if (worksRestoDays(role)) return !(await this.leavesOn([employeeId], ymd)).some((l) => l.type === RequestType.OFF);
    if (new Date(`${ymd}T00:00:00Z`).getUTCDay() === 0) return false;
    const holiday = await this.prisma.publicHoliday.findUnique({ where: { date: toDateOnly(ymd) }, select: { religious: true } });
    return !holiday?.religious;
  }

  /** Off, cuti, izin, dan sakit yang disetujui pada satu tanggal. */
  private leavesOn(employeeIds: string[], ymd: string) {
    const from = businessDateTime(ymd, '00:00');
    return this.prisma.employeeRequest.findMany({
      where: {
        employeeId: { in: employeeIds },
        status: RequestStatus.APPROVED,
        type: { in: [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF] },
        startDate: { lte: businessDateTime(ymd, '23:59') },
        OR: [{ endDate: { gte: from } }, { endDate: null, startDate: { gte: from } }],
      },
      select: { employeeId: true, type: true },
    });
  }

  /** Absen yang masih berjalan dari kemarin (shift lewat tengah malam, mis. 10:00-00:30), aturan 16 jam seperti tablet. */
  private openYesterday(employeeId: string, now: Date): Prisma.AttendanceWhereInput {
    return {
      employeeId,
      date: toDateOnly(addDays(businessDateString(now), -1)),
      clockOutTime: null,
      clockInTime: { gte: new Date(now.getTime() - OPEN_ATTENDANCE_MAX_MS) },
    };
  }

  /** Telat staf Kantor hanya dicatat (tanpa denda): menit sesudah jam masuk pribadi pada hari kerja. */
  async officePunctuality(who: { id: string; officeWorkStart: string | null; role: UserRole }, ymd: string, at: Date) {
    let lateMinutes = 0;
    if (who.officeWorkStart && (await this.isOfficeWorkday(who.id, who.role, ymd))) {
      lateMinutes = Math.max(0, Math.floor((at.getTime() - businessDateTime(ymd, who.officeWorkStart).getTime()) / 60_000));
    }
    return { lateMinutes, status: lateMinutes > 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT };
  }

  /** Lokasi HP harus di dalam radius kantor; jarak dikembalikan untuk disimpan. */
  async officeClockIn(userId: string, dto: OfficeClockDto) {
    const profile = await this.officeProfile(userId);
    const today = this.getTodayDate();
    const existing = await this.prisma.attendance.findFirst({ where: { employeeId: profile.id, date: today } });
    if (existing?.clockInTime) throw new BadRequestException('Anda sudah absen masuk hari ini');
    // Staf kantor absen tanpa cek lokasi (keputusan pemilik): cukup selfie yang cocok dengan wajah terdaftar
    if (!dto.photoBase64) throw new BadRequestException('Foto selfie wajib disertakan');
    const { photoUrl, score } = await this.faceEnrollment.verifyForAttendance(profile.id, dto.photoBase64!, FaceCheckKind.CLOCK_IN);

    const now = new Date();
    const ymd = businessDateString();
    const punctuality = await this.officePunctuality({ id: profile.id, officeWorkStart: profile.officeWorkStart, role: profile.user.role }, ymd, now);
    const data = {
      clockInTime: now,
      clockInPhotoUrl: photoUrl,
      clockInFaceScore: score,
      ...punctuality,
      source: AttendanceSource.MOBILE,
    };
    // Kunci yang sama dengan absen tablet; dibaca ulang supaya tombol yang ditekan dua kali tidak membuat dua absen
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${profile.id}))`;
      const row = await tx.attendance.findFirst({ where: { employeeId: profile.id, date: today } });
      if (row?.clockInTime) throw new BadRequestException('Anda sudah absen masuk hari ini');
      if (row) return tx.attendance.update({ where: { id: row.id }, data });
      return tx.attendance.create({ data: { ...data, employeeId: profile.id, outletId: profile.outletId, date: today } });
    });
  }

  async officeClockOut(userId: string, dto: OfficeClockDto) {
    const profile = await this.officeProfile(userId);
    const attendance =
      (await this.prisma.attendance.findFirst({ where: { employeeId: profile.id, date: this.getTodayDate() } })) ??
      (await this.prisma.attendance.findFirst({ where: this.openYesterday(profile.id, new Date()) }));
    if (!attendance?.clockInTime) throw new BadRequestException('Anda belum absen masuk hari ini');
    if (attendance.clockOutTime) throw new BadRequestException('Anda sudah absen pulang hari ini');
    // Staf kantor absen tanpa cek lokasi (keputusan pemilik): cukup selfie yang cocok dengan wajah terdaftar
    if (!dto.photoBase64) throw new BadRequestException('Foto selfie wajib disertakan');
    const { photoUrl, score } = await this.faceEnrollment.verifyForAttendance(profile.id, dto.photoBase64!, FaceCheckKind.CLOCK_OUT);
    return this.prisma.attendance.update({
      where: { id: attendance.id },
      data: {
        clockOutTime: new Date(),
        clockOutPhotoUrl: photoUrl,
        clockOutFaceScore: score,
      },
    });
  }

  private getTodayDate(): Date {
    return businessToday();
  }

  /**
   * Jadwal pada `date` menentukan keterlambatan: menit dari jam mulai kerja cabang `outlet`
   * (jenis hari: weekday, weekend atau libur nasional) sampai `at`.
   * Tanpa jadwal, absen tetap diterima sebagai hadir dan tidak dihitung terlambat.
   */
  async punctuality(employeeId: string, outlet: OutletHours, date: Date, at: Date) {
    const schedule = await this.prisma.shiftSchedule.findUnique({
      where: { employeeId_date: { employeeId, date } },
    });
    if (!schedule) {
      return { scheduleId: null, lateMinutes: 0, status: AttendanceStatus.PRESENT };
    }
    const ymd = date.toISOString().slice(0, 10);
    const { start } = workWindow(outlet, dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd)));
    return { scheduleId: schedule.id, ...lateness(ymd, start, at) };
  }

  /**
   * Jam kerja cabang diubah: absen masuk hari ini di cabang itu dihitung ulang dengan jam baru.
   * Hari sebelumnya tetap memakai jam yang berlaku saat itu.
   */
  async recomputeLatenessToday(outletId: string) {
    const ymd = businessDateString(new Date());
    const outlet = await this.prisma.outlet.findUniqueOrThrow({ where: { id: outletId } });
    const { start } = workWindow(outlet, dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd)));
    const rows = await this.prisma.attendance.findMany({
      where: {
        outletId,
        date: toDateOnly(ymd),
        clockInTime: { not: null },
        scheduleId: { not: null },
        status: { in: [AttendanceStatus.PRESENT, AttendanceStatus.LATE] },
      },
      select: { id: true, clockInTime: true, lateMinutes: true, status: true },
    });
    for (const r of rows) {
      const next = lateness(ymd, start, r.clockInTime!);
      if (next.lateMinutes === r.lateMinutes && next.status === r.status) continue;
      await this.prisma.attendance.update({ where: { id: r.id }, data: next });
    }
  }

  /** Cabang tempat kru bertugas hari ini: jadwal hari itu bila menunjuk cabang, selain itu cabang asal. */
  async workingOutletToday(employeeId: string, ymd = businessDateString()) {
    const schedule = await this.prisma.shiftSchedule.findUnique({
      where: { employeeId_date: { employeeId, date: toDateOnly(ymd) } },
      select: { outlet: true, employee: { select: { outlet: true } } },
    });
    if (!schedule) {
      const profile = await this.prisma.employeeProfile.findUnique({
        where: { id: employeeId },
        select: { outlet: true },
      });
      if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
      return profile.outlet;
    }
    return schedule.outlet ?? schedule.employee.outlet;
  }

  async getTodayStatus(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      include: { outlet: true, user: { select: { role: true } } },
    });
    if (!profile) {
      throw new NotFoundException('Profil karyawan tidak ditemukan');
    }

    const include = { breaks: { orderBy: { startBreak: 'asc' as const } }, outlet: true };
    const now = new Date();
    const todayYmd = businessDateString(now);
    // Absen kemarin yang belum pulang tetap hari kerjanya, supaya tombol Pulang tetap ada
    const attendance =
      (await this.prisma.attendance.findFirst({ where: { employeeId: profile.id, date: toDateOnly(todayYmd) }, include })) ??
      (await this.prisma.attendance.findFirst({ where: this.openYesterday(profile.id, now), include }));
    const ymd = attendance ? attendance.date.toISOString().slice(0, 10) : todayYmd;
    const today = toDateOnly(ymd);

    const activeBreak = attendance?.breaks.find((b) => b.endBreak === null) || null;
    const workingOutlet = await this.workingOutletToday(profile.id, ymd);

    // Jadwal hari kerja: jam dari jam kerja cabang bertugas sesuai jenis hari. scheduled null =
    // cabang belum menyusun jadwal hari itu sama sekali (tidak bisa dibedakan dari libur).
    const dayType = dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd));
    const window = workWindow(workingOutlet, dayType);
    const [mine, outletHasSchedules] = await Promise.all([
      this.prisma.shiftSchedule.findUnique({ where: { employeeId_date: { employeeId: profile.id, date: today } }, select: { id: true } }),
      this.prisma.shiftSchedule.count({
        where: { date: today, OR: [{ outletId: workingOutlet.id }, { outletId: null, employee: { outletId: workingOutlet.id } }] },
      }),
    ]);

    const office =
      profile.outlet.kind === OutletKind.KANTOR
        ? {
            isOffice: true,
            workStart: profile.officeWorkStart,
            workEnd: profile.officeWorkEnd,
            workday: await this.isOfficeWorkday(profile.id, profile.user.role, ymd),
            // Masuk setiap hari seperti resto; liburnya lewat pengajuan Off
            restoDays: worksRestoDays(profile.user.role),
            faceEnrolled: (await this.prisma.faceEnrollment.count({ where: { employeeId: profile.id } })) > 0,
            radiusM: profile.outlet.geofenceRadius,
          }
        : { isOffice: false };

    return {
      outlet: profile.outlet,
      office,
      workingOutletName: workingOutlet.name,
      // Cabang bertugas hari ini membuka absen HP untuk kru resto
      phoneAttendance: workingOutlet.kind === OutletKind.RESTO && workingOutlet.phoneAttendance,
      date: today,
      attendance: attendance || null,
      isOnBreak: !!activeBreak,
      currentBreak: activeBreak,
      schedule: {
        scheduled: mine ? true : outletHasSchedules ? false : null,
        dayType,
        workStart: window.start,
        workEnd: window.end,
        workStartAt: businessDateTime(ymd, window.start),
        // Jam pulang lewat tengah malam (mis. 09:00-01:00) jatuh di hari berikutnya
        workEndAt: businessDateTime(window.end > window.start ? ymd : addDays(ymd, 1), window.end),
        breakLimitMins: workingOutlet.breakLimitMins,
        lateGraceMins: LATE_GRACE_MINUTES,
        // Giliran istirahat yang dibagikan cabang hari ini (null = cabang tidak membagi giliran / tidak dijadwalkan)
        breakSlot: mine ? await this.roster.mySlot(profile.id, workingOutlet.id, ymd) : null,
      },
    };
  }

  async getHistory(userId: string, month?: number, year?: number) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');

    const [thisYear, thisMonth] = businessDateString().split('-').map(Number);
    const targetYear = year ?? thisYear;
    const targetMonth = month ?? thisMonth;
    if (!Number.isInteger(targetMonth) || targetMonth < 1 || targetMonth > 12 || !Number.isInteger(targetYear)) {
      throw new BadRequestException('Bulan harus 1-12 dan tahun berupa angka');
    }

    const { first: startDate, last: endDate } = monthDateRange(targetYear, targetMonth);

    const rows = await this.prisma.attendance.findMany({
      where: {
        employeeId: profile.id,
        date: { gte: startDate, lte: endDate },
      },
      include: { breaks: true, outlet: true },
      orderBy: { date: 'desc' },
    });
    return this.withBreakDay(rows, startDate.toISOString().slice(0, 10), endDate.toISOString().slice(0, 10));
  }

  /**
   * Jumlah orang hadir, telat, alpa, cuti/izin/sakit, dan off per cabang per hari dalam rentang (inklusif),
   * dengan aturan classifyDays yang sama seperti Kehadiran dan gaji. Untuk dashboard.
   */
  async dayKindCounts(outletIds: string[], from: string, to: string) {
    const out: Record<string, Record<string, DayCounts>> = {};
    const days: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    const first = toDateOnly(from);
    const last = toDateOnly(to);
    const today = businessDateString();
    for (const outletId of outletIds) {
      const byDay: Record<string, DayCounts> = (out[outletId] = {});
      const ids = (await this.prisma.employeeProfile.findMany({ where: { outletId, user: { isActive: true } }, select: { id: true } })).map((e) => e.id);
      if (!ids.length) continue;
      const [attendance, schedules, leaves] = await Promise.all([
        this.prisma.attendance.findMany({ where: { employeeId: { in: ids }, date: { gte: first, lte: last }, clockInTime: { not: null } }, select: { employeeId: true, date: true, lateMinutes: true } }),
        this.prisma.shiftSchedule.findMany({ where: { employeeId: { in: ids }, date: { gte: first, lte: last } }, select: { employeeId: true, date: true } }),
        this.prisma.employeeRequest.findMany({
          where: {
            employeeId: { in: ids },
            status: RequestStatus.APPROVED,
            type: { in: [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF] },
            startDate: { lte: businessDateTime(to, '23:59') },
            OR: [{ endDate: { gte: first } }, { endDate: null, startDate: { gte: first } }],
          },
          select: { employeeId: true, type: true, startDate: true, endDate: true },
        }),
      ]);
      const ymd = (d: Date) => d.toISOString().slice(0, 10);
      const rosterDates = Array.from(new Set(schedules.map((s) => ymd(s.date))));
      const manual = await manualDaysFor(this.prisma, ids, from, to);
      for (const id of ids) {
        const kinds = classifyDays(days, {
          today,
          ...withManualDays(
            {
              attendance: attendance.filter((a) => a.employeeId === id).map((a) => ({ date: ymd(a.date), lateMinutes: a.lateMinutes })),
              scheduledDates: schedules.filter((s) => s.employeeId === id).map((s) => ymd(s.date)),
              rosterDates,
            },
            manual.autoStart,
            manual.byEmployee.get(id) ?? [],
          ),
          approvedLeaves: leaves
            .filter((l) => l.employeeId === id && l.startDate)
            .map((l) => ({ type: l.type, start: businessDateString(l.startDate!), end: businessDateString(l.endDate ?? l.startDate!) })),
        });
        for (const [day, k] of Object.entries(kinds)) {
          const c = (byDay[day] ??= { present: 0, late: 0, absent: 0, leave: 0, off: 0 });
          if (k === 'HADIR') c.present++;
          else if (k === 'TELAT') (c.present++, c.late++);
          else if (k === 'MANGKIR') c.absent++;
          else if (k === 'OFF') c.off++;
          else if (k === 'CUTI_TAHUNAN' || k === 'CUTI_KHUSUS' || k === 'IZIN' || k === 'SAKIT') c.leave++;
        }
      }
    }
    return out;
  }

  /**
   * Rekap Kehadiran sebulan (YYYY-MM) satu cabang, atau satu periode gaji bila byPeriod: status tiap hari per karyawan aktif (aturan gaji),
   * absen hari itu dengan rincian istirahat, dan koreksi terakhir yang tidak ditolak.
   */
  async getMonthlyRecap(outletId: OutletFilter, month?: string, byPeriod = false) {
    if (typeof outletId !== 'string') throw new BadRequestException('Pilih cabang');
    let days: string[] = [];
    if (byPeriod) ({ month, days } = await periodDays(this.prisma, outletId, month));
    else {
      const [year, mon] = (month ?? '').split('-').map(Number);
      if (!/^\d{4}-\d{2}$/.test(month ?? '') || mon < 1 || mon > 12) throw new BadRequestException('Bulan harus berformat YYYY-MM');
      const range = monthDateRange(year, mon);
      for (let d = range.first.toISOString().slice(0, 10); d <= range.last.toISOString().slice(0, 10); d = addDays(d, 1)) days.push(d);
    }
    const first = toDateOnly(days[0]);
    const last = toDateOnly(days[days.length - 1]);

    const employees = await this.prisma.employeeProfile.findMany({
      where: { outletId, user: { isActive: true }, joinDate: { lte: businessDateTime(days[days.length - 1], '23:59') } },
      select: { id: true, fullName: true, nik: true, position: { select: { title: true } } },
      orderBy: { fullName: 'asc' },
    });
    const ids = employees.map((e) => e.id);
    const [attendance, schedules, leaves, corrections] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { employeeId: { in: ids }, date: { gte: first, lte: last }, clockInTime: { not: null } },
        include: { breaks: true, outlet: { select: { name: true, breakLimitMins: true } }, events: ACTIVITY_PHOTOS },
      }),
      this.prisma.shiftSchedule.findMany({
        where: { employeeId: { in: ids }, date: { gte: first, lte: last } },
        select: { employeeId: true, date: true, outletId: true, outlet: { select: { name: true } } },
      }),
      this.prisma.employeeRequest.findMany({
        where: {
          employeeId: { in: ids },
          status: { in: [RequestStatus.APPROVED, RequestStatus.PENDING_STORE_MANAGER, RequestStatus.PENDING_HR] },
          type: { in: [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF] },
          startDate: { lte: businessDateTime(days[days.length - 1], '23:59') },
          OR: [{ endDate: { gte: first } }, { endDate: null, startDate: { gte: first } }],
        },
        select: { employeeId: true, type: true, status: true, startDate: true, endDate: true },
      }),
      this.prisma.attendanceCorrection.findMany({
        where: { employeeId: { in: ids }, date: { gte: first, lte: last }, status: { not: 'REJECTED' } },
        select: { id: true, employeeId: true, date: true, type: true, clockIn: true, clockOut: true, reason: true, status: true },
      }),
    ]);
    const ymd = (d: Date) => d.toISOString().slice(0, 10);
    const withBreaks = await this.withBreakDay(attendance, days[0], days[days.length - 1]);
    const rosterDates = Array.from(new Set(schedules.map((s) => ymd(s.date))));
    const today = businessDateString();
    const manual = await manualDaysFor(this.prisma, ids, days[0], days[days.length - 1]);

    return {
      month,
      days,
      today,
      autoStart: manual.autoStart,
      employees: employees.map((e) => {
        const mine = withBreaks.filter((a) => a.employeeId === e.id);
        const manualMine = manual.byEmployee.get(e.id) ?? [];
        const asked = leaves
          .filter((l) => l.employeeId === e.id && l.startDate)
          .map((l) => ({ type: l.type, status: l.status, start: businessDateString(l.startDate!), end: businessDateString(l.endDate ?? l.startDate!) }));
        const manualOf = new Map(manualMine.map((m) => [m.date, m]));
        const kinds = classifyDays(days, {
          today,
          ...withManualDays(
            {
              attendance: mine.map((a) => ({ date: ymd(a.date), lateMinutes: a.lateMinutes })),
              scheduledDates: schedules.filter((s) => s.employeeId === e.id).map((s) => ymd(s.date)),
              rosterDates,
            },
            manual.autoStart,
            manualMine,
          ),
          approvedLeaves: asked.filter((l) => l.status === RequestStatus.APPROVED),
        });
        const pending = asked.filter((l) => l.status !== RequestStatus.APPROVED);
        const byDate = new Map(mine.map((a) => [ymd(a.date), a]));
        const fixOf = new Map(corrections.filter((c) => c.employeeId === e.id).map((c) => [ymd(c.date), c]));
        // Ditugaskan ke cabang lain hari itu (nama cabang)
        const awayOf = new Map(schedules.filter((s) => s.employeeId === e.id && s.outletId && s.outletId !== outletId).map((s) => [ymd(s.date), s.outlet?.name ?? 'cabang lain']));
        return {
          ...e,
          days: Object.fromEntries(days.map((d) => [d, { kind: kinds[d], manual: manualOf.get(d) ?? null, attendance: byDate.get(d) ?? null, correction: fixOf.get(d) ?? null, awayOutlet: awayOf.get(d) ?? null, pendingLeave: pending.find((l) => l.start <= d && l.end >= d)?.type ?? null }])),
        };
      }),
    };
  }

  /** Karyawan cabang untuk Presensi Harian, dengan libur yang disetujui dan hari kerja kantor pada tanggal itu. */
  async getAdminRoster(outletId?: OutletFilter, dateStr?: string) {
    const ymd = dateStr ? parseDateParam(dateStr) : businessDateString();
    const [employees, holiday] = await Promise.all([
      this.prisma.employeeProfile.findMany({ where: { ...(outletId && { outletId }) }, select: ROSTER_FIELDS, orderBy: { fullName: 'asc' } }),
      this.prisma.publicHoliday.findUnique({ where: { date: toDateOnly(ymd) }, select: { religious: true } }),
    ]);
    const leaves = await this.leavesOn(employees.map((e) => e.id), ymd);
    const officeOpen = new Date(`${ymd}T00:00:00Z`).getUTCDay() !== 0 && !holiday?.religious;
    return employees.map((e) => {
      const office = e.outlet.kind === OutletKind.KANTOR;
      const restoDays = office && worksRestoDays(e.user.role);
      // Off kru resto sudah menghapus jadwalnya, jadi tidak dikirim sebagai libur di sini
      const leave = leaves.find((l) => l.employeeId === e.id && (restoDays || l.type !== RequestType.OFF))?.type ?? null;
      return { ...e, leave, officeWorkday: office && (restoDays ? leave !== RequestType.OFF : officeOpen) };
    });
  }

  async getAdminDailyReport(outletId?: OutletFilter, dateStr?: string) {
    const targetDate = dateStr ? toDateOnly(parseDateParam(dateStr)) : this.getTodayDate();

    const rows = await this.prisma.attendance.findMany({
      where: {
        date: targetDate,
        ...(outletId && { outletId }),
      },
      include: {
        employee: { select: ROSTER_FIELDS },
        outlet: true,
        breaks: true,
        events: ACTIVITY_PHOTOS,
      },
      orderBy: { clockInTime: 'asc' },
    });

    // Jam kerja yang berlaku hari itu, untuk menampilkan "mulai jam ..." dan batas istirahat
    const ymd = targetDate.toISOString().slice(0, 10);
    const dayType = dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd));
    return (await this.withBreakDay(rows, ymd, ymd)).map((r) => {
      const hours = workWindow(r.outlet, dayType);
      return {
        ...r,
        dayType,
        expectedStart: r.scheduleId ? hours.start : null,
        expectedEnd: r.scheduleId ? hours.end : null,
      };
    });
  }
}
