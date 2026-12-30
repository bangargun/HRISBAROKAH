import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { BUSINESS_TIMEZONE, addDays, businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { holidaysBetween } from '../../common/utils/work-hours.util';
import { breakLateCharges, payrollPeriod } from '../payroll/payroll.calculator';
import { PayrollService } from '../payroll/payroll.service';
import { breakLateMinutes, effectiveBreakEnd } from './break-late.util';
import { activeManualDays, attendanceAutoStart, manualBreakMinutes, manualDaysFor } from '../../common/utils/manual-attendance.util';
import { BreakSkipService } from './break-skip.service';
import { renderBreakRecap } from './break-recap-pdf';

export const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Jam HH:mm pada tanggal absen; jam lebih awal dari `after` berarti lewat tengah malam. */
function atTime(date: string, time: string, after?: Date) {
  const t = businessDateTime(date, time);
  return after && t.getTime() <= after.getTime() ? new Date(t.getTime() + 86_400_000) : t;
}

/** Istirahat seorang kru pada satu tanggal, dengan denda hari itu (rumus gaji). */
export interface DayBreak {
  breaks: { start: string; end: string | null; minutes: number }[];
  lateMinutes: number;
  charged: number;
  penalty: number;
}

/**
 * Rekap istirahat per cabang dan periode gaji: setiap istirahat dengan menit terlambat kembali,
 * toleransi harian/periode dan menit yang dipotong (rumus sama dengan gaji). HR bisa mengubah atau
 * menambah istirahat; perubahan masuk ke gaji saat draf dihitung ulang.
 */
@Injectable()
export class BreakRecapService {
  constructor(
    private prisma: PrismaService,
    private payroll: PayrollService,
    private skips: BreakSkipService,
  ) {}

  async recap(actor: AuthUser, outletId: string, year: number, month: number) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa melihat rekap istirahat cabang Anda sendiri');
    return this.recapFor(outletId, year, month);
  }

  async pdf(actor: AuthUser, outletId: string, year: number, month: number, employeeId?: string) {
    const recap = await this.recap(actor, outletId, year, month);
    const today = businessDateString();
    const dates: string[] = [];
    for (let d = recap.period.start; d <= recap.period.end && d <= today; d = addDays(d, 1)) dates.push(d);
    const who = employeeId ? recap.summary.find((s) => s.employeeId === employeeId)?.fullName : undefined;
    if (employeeId && !who) throw new NotFoundException('Karyawan ini belum punya istirahat pada periode ini');
    return { data: await renderBreakRecap(recap, dates, employeeId), fileName: `Istirahat ${who ?? recap.outlet.name} ${year}-${String(month).padStart(2, '0')}.pdf` };
  }

  /** Rekap tanpa pemeriksaan akses: pemanggil sudah memastikan cabangnya (mis. tablet cabang itu). */
  async recapFor(outletId: string, year: number, month: number) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    const period = payrollPeriod(year, month, outlet.payrollCutoffDay);
    const [rules, holidays] = await Promise.all([this.payroll.rulesFor(outletId), holidaysBetween(this.prisma, period.start, period.end)]);
    const autoStart = await attendanceAutoStart(this.prisma);
    const all = await this.prisma.attendance.findMany({
      where: { outletId, date: { gte: toDateOnly(period.start), lte: toDateOnly(period.end) }, breaks: { some: {} } },
      include: {
        breaks: { orderBy: { startBreak: 'asc' } },
        employee: { select: { id: true, fullName: true, position: { select: { title: true } } } },
      },
      orderBy: [{ date: 'asc' }],
    });
    // Tanggal yang memakai isian manual: istirahat otomatisnya tidak dihitung (sama dengan gaji)
    const manual = await this.prisma.manualAttendanceDay.findMany({
      where: {
        AND: [{ OR: [{ employee: { outletId } }, { employeeId: { in: all.map((a) => a.employeeId) } }] }, activeManualDays(autoStart)],
        date: { gte: toDateOnly(period.start), lte: toDateOnly(period.end) },
      },
      include: { employee: { select: { outletId: true, fullName: true, position: { select: { title: true } } } } },
    });
    const replaced = new Set(manual.map((m) => `${m.employeeId}|${ymd(m.date)}`));
    const attendances = all.filter((a) => !(autoStart && ymd(a.date) < autoStart) && !replaced.has(`${a.employeeId}|${ymd(a.date)}`));
    const slots = await this.prisma.breakRoster.findMany({
      where: { outletId, date: { gte: toDateOnly(period.start), lte: toDateOnly(period.end) } },
      select: { employeeId: true, date: true, startAt: true, endAt: true },
    });
    const slotOf = new Map(slots.map((s) => [`${s.employeeId}|${ymd(s.date)}`, `${hhmm(s.startAt)}–${hhmm(s.endAt)}`]));
    const editorIds = [...new Set(attendances.flatMap((a) => a.breaks.map((b) => b.editedById).filter(Boolean) as string[]))];
    const editors = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: editorIds } }, select: { id: true, username: true } })).map((u) => [u.id, u.username]),
    );
    const now = new Date();

    const rows: Array<{
      breakId: string | null;
      attendanceId: string | null;
      manual: boolean;
      employeeId: string;
      fullName: string;
      position: string;
      date: string;
      session: string | null;
      start: string;
      end: string | null;
      countedUntil: string | null;
      minutes: number;
      lateMinutes: number;
      autoStarted: boolean;
      outsideRoster: boolean;
      edited: { at: Date; by: string | null; note: string | null } | null;
      tolerated: number;
      charged: number;
    }> = attendances.flatMap((a) =>
      a.breaks.map((b) => {
        const date = ymd(a.date);
        const end = effectiveBreakEnd(b, a.clockOutTime, date, outlet, holidays, now);
        return {
          breakId: b.id,
          attendanceId: a.id,
          manual: false,
          employeeId: a.employeeId,
          fullName: a.employee.fullName,
          position: a.employee.position?.title ?? '-',
          date,
          session: slotOf.get(`${a.employeeId}|${date}`) ?? null,
          start: hhmm(b.startBreak),
          end: b.endBreak ? hhmm(b.endBreak) : null,
          // Belum menekan selesai: dihitung sampai pulang / tutup cabang / sekarang
          countedUntil: b.endBreak ? null : hhmm(end),
          minutes: Math.round((end.getTime() - b.startBreak.getTime()) / 60_000),
          lateMinutes: breakLateMinutes(b.startBreak, end, outlet.breakLimitMins),
          autoStarted: b.autoStarted,
          outsideRoster: b.outsideRoster,
          edited: b.editedAt ? { at: b.editedAt, by: editors.get(b.editedById ?? '') ?? null, note: b.editNote } : null,
          tolerated: 0,
          charged: 0,
        };
      }),
    );

    // Jam istirahat dari isian manual, sama dengan yang dihitung gaji
    for (const m of manual) {
      if (m.breakStart && m.breakEnd && m.employee.outletId === outletId) {
        const minutes = manualBreakMinutes(m.breakStart, m.breakEnd);
        rows.push({
          breakId: null,
          attendanceId: null,
          manual: true,
          employeeId: m.employeeId,
          fullName: m.employee.fullName,
          position: m.employee.position?.title ?? '-',
          date: ymd(m.date),
          session: null,
          start: m.breakStart,
          end: m.breakEnd,
          countedUntil: null,
          minutes,
          lateMinutes: Math.max(0, minutes - outlet.breakLimitMins),
          autoStarted: false,
          outsideRoster: false,
          edited: null,
          tolerated: 0,
          charged: 0,
        });
      }
    }

    // Toleransi per kru: per hari lalu per periode (sama dengan hitung gaji)
    const byEmployee = new Map<string, typeof rows>();
    for (const r of rows) byEmployee.set(r.employeeId, [...(byEmployee.get(r.employeeId) ?? []), r]);
    const summary = [];
    for (const [employeeId, list] of byEmployee) {
      const perDay = new Map<string, number>();
      for (const r of list) perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.lateMinutes);
      const charges = breakLateCharges([...perDay].map(([date, minutes]) => ({ date, minutes })), rules);
      for (const c of charges) {
        const first = list.find((r) => r.date === c.date && r.lateMinutes > 0)!;
        first.tolerated = c.tolerated;
        first.charged = c.charged;
      }
      const charged = charges.reduce((n, c) => n + c.charged, 0);
      const tolerated = charges.reduce((n, c) => n + c.tolerated, 0);
      summary.push({
        employeeId,
        fullName: list[0].fullName,
        position: list[0].position,
        days: perDay.size,
        lateMinutes: list.reduce((n, r) => n + r.lateMinutes, 0),
        tolerated,
        charged,
        // Ketepatan: istirahat yang kembali dalam batas, dan rata-rata lamanya
        breaks: list.length,
        onTime: list.filter((r) => r.lateMinutes === 0).length,
        avgMinutes: Math.round(list.reduce((n, r) => n + r.minutes, 0) / list.length),
        // Sisa jatah toleransi telat periode ini (habis = telat berikutnya langsung dipotong)
        toleranceLeft: Math.max(0, rules.breakLateMonthlyTolerance - tolerated),
        penalty: Math.round(charged * rules.breakLatePenaltyPerMinute),
        autoStarted: list.filter((r) => r.autoStarted).length,
      });
    }
    summary.sort((a, b) => b.charged - a.charged || a.fullName.localeCompare(b.fullName, 'id'));
    rows.sort((a, b) => b.date.localeCompare(a.date) || a.fullName.localeCompare(b.fullName, 'id') || a.start.localeCompare(b.start));
    return {
      outlet: { id: outlet.id, name: outlet.name, breakLimitMins: outlet.breakLimitMins },
      period,
      rules: {
        dailyTolerance: rules.breakLateDailyTolerance,
        monthlyTolerance: rules.breakLateMonthlyTolerance,
        penaltyPerMinute: rules.breakLatePenaltyPerMinute,
      },
      rows,
      summary,
      // Lembur tanpa istirahat (tunai kasir, di luar gaji)
      skips: await this.skips.between({ outletId }, period.start, period.end),
    };
  }

  /**
   * Istirahat dan denda per kru per tanggal (YYYY-MM-DD, inklusif) di satu cabang, key `employeeId|tanggal`.
   * Memakai recapFor tiap periode gaji yang beririsan, agar toleransi per periode sama dengan gaji.
   */
  async dayFines(outletId: string, from: string, to: string): Promise<Map<string, DayBreak>> {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId }, select: { payrollCutoffDay: true } });
    const out = new Map<string, DayBreak>();
    if (!outlet) return out;
    let [y, m] = from.split('-').map(Number);
    for (;;) {
      const period = payrollPeriod(y, m, outlet.payrollCutoffDay);
      if (period.start > to) break;
      if (period.end >= from) {
        const recap = await this.recapFor(outletId, y, m);
        for (const r of recap.rows) {
          if (r.date < from || r.date > to) continue;
          const key = `${r.employeeId}|${r.date}`;
          const day = out.get(key) ?? { breaks: [], lateMinutes: 0, charged: 0, penalty: 0 };
          day.breaks.push({ start: r.start, end: r.end, minutes: r.minutes });
          day.lateMinutes += r.lateMinutes;
          day.charged += r.charged;
          day.penalty = Math.round(day.charged * recap.rules.penaltyPerMinute);
          out.set(key, day);
        }
      }
      [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
    }
    for (const d of out.values()) d.breaks.sort((a, b) => a.start.localeCompare(b.start));
    return out;
  }

  /** Kru cabang yang punya absen pada tanggal itu (untuk menambah istirahat yang lupa ditekan). */
  async attendancesOn(actor: AuthUser, outletId: string, date: string) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa melihat cabang Anda sendiri');
    const rows = await this.prisma.attendance.findMany({
      where: { outletId, date: toDateOnly(date), clockInTime: { not: null } },
      include: { employee: { select: { fullName: true } } },
      orderBy: { employee: { fullName: 'asc' } },
    });
    // Hari yang diisi manual memakai jam istirahat dari isiannya, jadi tidak ditawarkan di sini
    const manual = await manualDaysFor(this.prisma, rows.map((a) => a.employeeId), date, date);
    return rows.filter((a) => !manual.byEmployee.has(a.employeeId)).map((a) => ({
      attendanceId: a.id,
      fullName: a.employee.fullName,
      clockIn: a.clockInTime ? hhmm(a.clockInTime) : null,
      clockOut: a.clockOutTime ? hhmm(a.clockOutTime) : null,
    }));
  }

  private times(date: string, start: string, end: string | null | undefined, clockIn: Date | null) {
    const startAt = atTime(date, start, clockIn ? new Date(clockIn.getTime() - 60_000) : undefined);
    const endAt = end ? atTime(date, end, startAt) : null;
    if (endAt && endAt.getTime() - startAt.getTime() > 16 * 3_600_000) throw new BadRequestException('Jam selesai istirahat tidak masuk akal');
    return { startAt, endAt };
  }

  fields(startAt: Date, endAt: Date | null, limit: number) {
    if (!endAt) return { startBreak: startAt, endBreak: null, totalMinutes: null, isOverLimit: false, overLimitMins: 0 };
    const totalMinutes = Math.round((endAt.getTime() - startAt.getTime()) / 60_000);
    return { startBreak: startAt, endBreak: endAt, totalMinutes, isOverLimit: totalMinutes > limit, overLimitMins: Math.max(0, totalMinutes - limit) };
  }

  async update(actor: AuthUser, breakId: string, dto: { start: string; end?: string | null; note: string }) {
    const brk = await this.prisma.attendanceBreak.findUnique({
      where: { id: breakId },
      include: { attendance: { include: { outlet: { select: { breakLimitMins: true } } } } },
    });
    if (!brk) throw new NotFoundException('Data istirahat tidak ditemukan');
    assertOutletAccess(actor, brk.attendance.outletId, 'Anda hanya bisa mengubah istirahat cabang Anda sendiri');
    const { startAt, endAt } = this.times(ymd(brk.attendance.date), dto.start, dto.end, brk.attendance.clockInTime);
    await this.prisma.attendanceBreak.update({
      where: { id: breakId },
      data: { ...this.fields(startAt, endAt, brk.attendance.outlet.breakLimitMins), editedById: actor.id, editedAt: new Date(), editNote: dto.note.trim() },
    });
    return { ok: true };
  }

  async create(actor: AuthUser, dto: { attendanceId: string; start: string; end?: string | null; note: string }) {
    const att = await this.prisma.attendance.findUnique({
      where: { id: dto.attendanceId },
      include: { outlet: { select: { breakLimitMins: true } }, breaks: { where: { endBreak: null }, select: { id: true } } },
    });
    if (!att || !att.clockInTime) throw new NotFoundException('Absen tidak ditemukan');
    assertOutletAccess(actor, att.outletId, 'Anda hanya bisa mengubah istirahat cabang Anda sendiri');
    if (!dto.end && att.breaks.length) throw new BadRequestException('Kru ini masih punya istirahat yang belum selesai');
    const { startAt, endAt } = this.times(ymd(att.date), dto.start, dto.end, att.clockInTime);
    await this.prisma.attendanceBreak.create({
      data: { attendanceId: att.id, ...this.fields(startAt, endAt, att.outlet.breakLimitMins), editedById: actor.id, editedAt: new Date(), editNote: dto.note.trim() },
    });
    return { ok: true };
  }
}
