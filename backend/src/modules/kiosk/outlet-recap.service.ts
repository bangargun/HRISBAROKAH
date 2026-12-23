import { Injectable, NotFoundException } from '@nestjs/common';
import { RequestStatus, RequestType, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  BUSINESS_TIMEZONE,
  addDays,
  businessDateString,
  businessDateTime,
  toDateOnly,
} from '../../common/utils/business-date.util';
import { manualDaysFor } from '../../common/utils/manual-attendance.util';
import { dayTypeFor, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';
import { payrollPeriod } from '../payroll/payroll.calculator';
import { PayrollService } from '../payroll/payroll.service';
import { BreakRecapService } from '../breaks/break-recap.service';

const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.OWNER];
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const UPCOMING_DAYS = 14;

/** Alasan tidak masuk di rekap tablet. */
export type AwayKind = 'SAKIT_INAP' | 'SAKIT_JALAN' | 'SAKIT_TANPA_SURAT' | 'IZIN' | 'CUTI' | 'OFF';
const AWAY_OF = (type: RequestType, sickType: string | null): AwayKind | null => {
  if (type === RequestType.SAKIT) return sickType === 'RAWAT_INAP' ? 'SAKIT_INAP' : sickType === 'TANPA_SURAT' ? 'SAKIT_TANPA_SURAT' : 'SAKIT_JALAN';
  if (type === RequestType.IZIN) return 'IZIN';
  if (type === RequestType.CUTI_TAHUNAN || type === RequestType.CUTI_KHUSUS) return 'CUTI';
  if (type === RequestType.OFF) return 'OFF';
  return null;
};

/**
 * Rekapan cabang untuk tablet absen (tanpa login, tanpa angka gaji): kehadiran hari ini dan periode gaji
 * ini, istirahat, serta off & cuti. Hanya kru aktif cabang tablet itu.
 */
@Injectable()
export class OutletRecapService {
  constructor(
    private prisma: PrismaService,
    private payroll: PayrollService,
    private breaks: BreakRecapService,
  ) {}

  async forOutlet(outletId: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    const now = new Date();
    const today = businessDateString(now);
    let [year, month] = today.split('-').map(Number);
    if (today > payrollPeriod(year, month, outlet.payrollCutoffDay).end) [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
    const period = payrollPeriod(year, month, outlet.payrollCutoffDay);
    const from = toDateOnly(period.start);
    const to = toDateOnly(today);

    const crew = await this.prisma.employeeProfile.findMany({
      where: { outletId, user: { isActive: true, role: { notIn: ADMIN_ROLES } } },
      select: { id: true, fullName: true, position: { select: { title: true } } },
      orderBy: { fullName: 'asc' },
    });
    const ids = crew.map((c) => c.id);
    const [attendance, schedules, requests, rules, holidays, breakRecap] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { employeeId: { in: ids }, date: { gte: from, lte: to }, clockInTime: { not: null } },
        select: { employeeId: true, date: true, clockInTime: true, clockOutTime: true, lateMinutes: true },
      }),
      this.prisma.shiftSchedule.findMany({ where: { employeeId: { in: ids }, date: { gte: from, lte: to } }, select: { employeeId: true, date: true } }),
      this.prisma.employeeRequest.findMany({
        where: {
          employeeId: { in: ids },
          type: { in: [RequestType.SAKIT, RequestType.IZIN, RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.OFF] },
          startDate: { not: null, lte: businessDateTime(addDays(today, UPCOMING_DAYS), '23:59') },
          OR: [{ endDate: { gte: from } }, { endDate: null, startDate: { gte: from } }],
        },
        select: { employeeId: true, type: true, sickType: true, status: true, startDate: true, endDate: true, totalDays: true },
        orderBy: { startDate: 'asc' },
      }),
      this.payroll.rulesFor(outletId),
      holidaysBetween(this.prisma, period.start, today),
      this.breaks.recapFor(outletId, year, month),
    ]);

    // Batas "belum absen" hari ini: jam tutup cabang (lewat tengah malam = esok hari)
    const win = workWindow(outlet, dayTypeFor(today, holidays));
    let close = businessDateTime(today, win.end);
    if (win.end <= win.start) close = new Date(close.getTime() + 86_400_000);
    const todayOver = now.getTime() >= close.getTime();

    const key = (id: string, d: string) => `${id}|${d}`;
    const present = new Map(attendance.map((a) => [key(a.employeeId, ymd(a.date)), a]));
    const scheduled = new Set(schedules.map((s) => key(s.employeeId, ymd(s.date))));
    const approved = requests.filter((r) => r.status === RequestStatus.APPROVED);
    const awayOn = new Map<string, AwayKind>();
    for (const r of approved) {
      const kind = AWAY_OF(r.type, r.sickType);
      if (!kind || !r.startDate) continue;
      const first = businessDateString(r.startDate);
      const last = businessDateString(r.endDate ?? r.startDate);
      for (let d = first < period.start ? period.start : first; d <= last && d <= today; d = addDays(d, 1)) {
        if (!awayOn.has(key(r.employeeId, d))) awayOn.set(key(r.employeeId, d), kind);
      }
    }
    const hasRoster = new Set(schedules.map((s) => s.employeeId));
    // Hari tanpa jadwal cabang sama sekali bukan off: jadwalnya belum disusun (sama dengan gaji)
    const rosterDates = new Set(schedules.map((s) => ymd(s.date)));

    // ---------- hari ini ----------
    const todayRows = crew.map((c) => {
      const a = present.get(key(c.id, today));
      const away = awayOn.get(key(c.id, today));
      const base = { employeeId: c.id, fullName: c.fullName, position: c.position?.title ?? '-' };
      if (a?.clockInTime) {
        return {
          ...base,
          status: a.lateMinutes > 0 ? ('LATE' as const) : ('ON_TIME' as const),
          clockIn: hhmm(a.clockInTime),
          clockOut: a.clockOutTime ? hhmm(a.clockOutTime) : null,
          lateMinutes: a.lateMinutes,
        };
      }
      if (away) return { ...base, status: 'AWAY' as const, reason: away };
      if (scheduled.has(key(c.id, today))) return { ...base, status: todayOver ? ('NO_NOTICE' as const) : ('NOT_YET' as const) };
      return { ...base, status: 'NOT_SCHEDULED' as const };
    });

    // ---------- periode ini, per kru ----------
    const days: string[] = [];
    for (let d = period.start; d <= today; d = addDays(d, 1)) days.push(d);
    const manual = await manualDaysFor(this.prisma, ids, period.start, today);
    const periodRows = crew.map((c) => {
      // Hari yang diisi manual HR menggantikan absen, sama dengan gaji
      const manualOf = new Map((manual.byEmployee.get(c.id) ?? []).map((m) => [m.date, m]));
      const row = {
        employeeId: c.id,
        fullName: c.fullName,
        present: 0,
        lateDays: 0,
        lateMinutes: 0,
        SAKIT_INAP: 0,
        SAKIT_JALAN: 0,
        SAKIT_TANPA_SURAT: 0,
        IZIN: 0,
        CUTI: 0,
        OFF: 0,
        noNotice: 0,
      };
      for (const d of days) {
        const m = manualOf.get(d);
        if (m) {
          if (m.kind === 'ALPA') row.noNotice++;
          else if (m.kind === 'OFF') row.OFF++;
          else {
            row.present++;
            if (m.kind === 'TELAT') {
              row.lateDays++;
              row.lateMinutes += m.lateMinutes;
            }
          }
          continue;
        }
        if (manual.autoStart && d < manual.autoStart) continue;
        const a = present.get(key(c.id, d));
        if (a) {
          row.present++;
          if (a.lateMinutes > 0) {
            row.lateDays++;
            row.lateMinutes += a.lateMinutes;
          }
          continue;
        }
        const away = awayOn.get(key(c.id, d));
        if (away) row[away]++;
        else if (scheduled.has(key(c.id, d))) {
          // Hari ini baru dihitung tanpa keterangan setelah jam tutup cabang
          if (d < today || todayOver) row.noNotice++;
        } else if (hasRoster.has(c.id) && rosterDates.has(d)) row.OFF++;
      }
      return row;
    });

    // ---------- istirahat ----------
    const breakToday = breakRecap.rows.filter((r) => r.date === today && ids.includes(r.employeeId));

    // ---------- off & cuti ----------
    const offBy = new Map(periodRows.map((r) => [r.employeeId, r.OFF]));
    const nameOf = new Map(crew.map((c) => [c.id, c.fullName]));
    const upcoming = requests
      .filter((r) => r.startDate && (r.status === RequestStatus.PENDING_STORE_MANAGER || r.status === RequestStatus.PENDING_HR || (r.status === RequestStatus.APPROVED && businessDateString(r.endDate ?? r.startDate) >= today)))
      .map((r) => ({
        fullName: nameOf.get(r.employeeId) ?? '-',
        kind: AWAY_OF(r.type, r.sickType),
        status: r.status,
        startDate: businessDateString(r.startDate!),
        endDate: businessDateString(r.endDate ?? r.startDate!),
        totalDays: r.totalDays,
      }));

    return {
      outlet: { id: outlet.id, name: outlet.name, breakLimitMins: outlet.breakLimitMins },
      today,
      period,
      attendance: { today: todayRows, period: periodRows },
      breaks: {
        today: breakToday,
        period: breakRecap.summary,
        rules: breakRecap.rules,
      },
      leave: {
        offQuota: rules.offQuota,
        crew: crew.map((c) => ({ employeeId: c.id, fullName: c.fullName, offTaken: offBy.get(c.id) ?? 0, hasRoster: hasRoster.has(c.id) })),
        upcoming,
      },
    };
  }
}
