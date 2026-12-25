import { BadRequestException, Injectable } from '@nestjs/common';
import { CoachingStatus, ExitStatus, LegalDocCategory, LegalDocStatus, OutletKind, PayrollStatus, SanctionType, TrainingBondStatus, TrainingSessionStatus } from '@prisma/client';
import { roleAccess } from '../../common/guards/role-access.store';
import { contractApproval } from '../legal-docs/contract-approval';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { addDays, businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { AttendanceService, DayCounts } from '../attendance/attendance.service';
import { BreakRecapService } from '../breaks/break-recap.service';
import { PayrollService } from '../payroll/payroll.service';
import { payrollPeriod } from '../payroll/payroll.calculator';

const MAX_RANGE_DAYS = 93;
const CONTRACT_NOTICE_DAYS = 30;
const daysInclusive = (from: string, to: string) => Math.round((toDateOnly(to).getTime() - toDateOnly(from).getTime()) / 86_400_000) + 1;

export type CalendarKind = 'TRAINING' | 'QUIZ' | 'COACHING' | 'HOLIDAY';
export interface CalendarEvent {
  id: string;
  kind: CalendarKind;
  title: string;
  /** Kuis berlangsung dari start sampai end (batas kerjakan); jenis lain satu hari */
  start: string;
  end: string;
  detail: string;
  done: boolean;
}

const NO_DAYS: DayCounts = { present: 0, late: 0, absent: 0, leave: 0, off: 0 };
const totals = (list: DayCounts[]): DayCounts =>
  list.reduce((t, c) => ({ present: t.present + c.present, late: t.late + c.late, absent: t.absent + c.absent, leave: t.leave + c.leave, off: t.off + c.off }), { present: 0, late: 0, absent: 0, leave: 0, off: 0 });
/** Persen hadir dari hari wajib masuk (hadir + alpa); null bila tidak ada hari wajib masuk. */
const rate = (c: DayCounts) => (c.present + c.absent ? Math.round((c.present / (c.present + c.absent)) * 1000) / 10 : null);

/** Angka dashboard SDM resto untuk rentang tanggal dan cabang (kepala cabang: cabangnya sendiri). */
@Injectable()
export class DashboardService {
  constructor(
    private prisma: PrismaService,
    private attendance: AttendanceService,
    private breakRecap: BreakRecapService,
    private payroll: PayrollService,
  ) {}

  async summary(actor: AuthUser, from?: string, to?: string, outletId?: string) {
    if (!from || !to) throw new BadRequestException('Isi rentang tanggal (from, to)');
    parseDateParam(from);
    parseDateParam(to);
    if (from > to) throw new BadRequestException('Tanggal awal harus sebelum tanggal akhir');
    const length = daysInclusive(from, to);
    if (length > MAX_RANGE_DAYS) throw new BadRequestException(`Rentang maksimal ${MAX_RANGE_DAYS} hari`);
    const scope = scopedOutletId(actor, outletId || undefined);

    const outlets = await this.prisma.outlet.findMany({
      where: { kind: OutletKind.RESTO, isActive: true, ...(scope && { id: scope }) },
      select: { id: true, name: true, payrollCutoffDay: true },
      orderBy: { name: 'asc' },
    });
    const ids = outlets.map((o) => o.id);
    const prevTo = addDays(from, -1);
    const prevFrom = addDays(from, -length);

    const [headcount, daysNow, daysPrev, turnoverNow, turnoverPrev, turnoverByOutlet, breaksNow, breaksPrev, kpi, tasks, todo] = await Promise.all([
      this.headcount(outlets),
      this.attendance.dayKindCounts(ids, from, to),
      this.attendance.dayKindCounts(ids, prevFrom, prevTo),
      this.turnover(ids, from, to),
      this.turnover(ids, prevFrom, prevTo),
      Promise.all(ids.map((id) => this.turnover([id], from, to))),
      this.breaksOver(ids, from, to),
      this.breaksOver(ids, prevFrom, prevTo),
      this.kpi(outlets, from, to),
      this.tasksDone(ids, from, to),
      this.todo(ids),
    ]);
    const now = totals(Object.values(daysNow).flatMap((d) => Object.values(d)));
    const prev = totals(Object.values(daysPrev).flatMap((d) => Object.values(d)));
    const { byDay, byOutlet: breaksByOutlet, ...breaksOver } = breaksNow;

    const daily: ({ date: string; breaksLate: number } & DayCounts)[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      daily.push({ date: d, ...totals(ids.map((id) => daysNow[id]?.[d]).filter((c): c is DayCounts => !!c)), breaksLate: byDay.get(d) ?? 0 });
    }
    // Hari terakhir rentang yang sudah terjadi: biasanya hari ini
    const today = businessDateString();
    const lastDay = from > today ? null : to < today ? to : today;
    const byOutlet = outlets.map((o, i) => {
      const c = totals(Object.values(daysNow[o.id] ?? {}));
      const hc = headcount.find((h) => h.outletId === o.id)!;
      const b = breaksByOutlet.get(o.id) ?? { days: 0, penalty: 0 };
      return {
        outletId: o.id,
        name: o.name,
        attendanceRate: rate(c),
        lastDay: (lastDay && daysNow[o.id]?.[lastDay]) || NO_DAYS,
        present: c.present,
        late: c.late,
        absent: c.absent,
        leave: c.leave,
        breakDays: b.days,
        breakPenalty: b.penalty,
        exits: turnoverByOutlet[i].exits,
        turnoverPercent: turnoverByOutlet[i].percent,
        kpiAverage: kpi.byOutlet.find((k) => k.outletId === o.id)?.average ?? null,
        actual: hc.actual,
        ideal: hc.ideal,
      };
    });
    return {
      range: { from, to },
      lastDay,
      previous: { from: prevFrom, to: prevTo },
      outlets: outlets.map((o) => ({ id: o.id, name: o.name })),
      headcount,
      attendance: { current: { ...now, rate: rate(now) }, previous: { ...prev, rate: rate(prev) } },
      absence: { current: { absent: now.absent, leave: now.leave, off: now.off }, previous: { absent: prev.absent, leave: prev.leave, off: prev.off } },
      turnover: { current: turnoverNow, previous: turnoverPrev },
      breaksOver: { ...breaksOver, previousDays: breaksPrev.days },
      daily,
      byOutlet,
      kpi,
      tasks,
      todo,
    };
  }

  /** Tugas (kru dan kepala cabang) yang batas waktunya sudah lewat atau sudah dilaporkan, dan berapa yang dilaporkan. */
  private async tasksDone(outletIds: string[], from: string, to: string) {
    const where = { outletId: { in: outletIds }, date: { gte: toDateOnly(from), lte: toDateOnly(to) }, cancelledAt: null };
    const [done, missed] = await Promise.all([
      this.prisma.task.count({ where: { ...where, submittedAt: { not: null } } }),
      this.prisma.task.count({ where: { ...where, submittedAt: null, dueAt: { lt: new Date() } } }),
    ]);
    return { done, total: done + missed };
  }

  /** Yang perlu ditindak hari ini, tidak ikut rentang tanggal: kontrak habis, SP bulan ini, gaji belum final. */
  private async todo(outletIds: string[]) {
    const today = businessDateString();
    const active = { outletId: { in: outletIds }, user: { isActive: true } };
    const [contracts, inApproval, warnings, drafts, letters] = await Promise.all([
      // Kontrak terbaru tiap karyawan: yang sudah diperpanjang atau diangkat tetap tidak dihitung lagi
      this.prisma.legalDocument.findMany({
        where: { category: LegalDocCategory.PKWT, status: LegalDocStatus.ISSUED, employee: active, NOT: { sentAt: { not: null }, signedAt: null } },
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
        distinct: ['employeeId'],
        select: { expiredDate: true },
      }),
      this.prisma.legalDocument.findMany({
        where: { sentAt: { not: null }, signedAt: null, status: LegalDocStatus.ISSUED, employee: active },
        include: { answers: true },
      }),
      this.prisma.sanction.findMany({
        where: { type: { not: SanctionType.TEGURAN_LISAN }, createdAt: { gte: new Date(`${today.slice(0, 7)}-01T00:00:00+07:00`) }, employee: active },
        distinct: ['employeeId'],
        select: { id: true },
      }),
      this.prisma.payroll.findMany({ where: { outletId: { in: outletIds }, status: PayrollStatus.DRAFT, periodEnd: { lt: toDateOnly(today) } }, distinct: ['outletId'], select: { id: true } }),
      this.prisma.trainingBond.findMany({
        where: { employee: active, session: { status: TrainingSessionStatus.PLANNED } },
        orderBy: { createdAt: 'desc' },
        distinct: ['sessionId', 'employeeId'],
        select: { status: true, employeeId: true, session: { select: { participants: { select: { employeeId: true } } } } },
      }),
    ]);
    const ends = contracts.flatMap((c) => (c.expiredDate ? [c.expiredDate.toISOString().slice(0, 10)] : []));
    const stages = inApproval.map((d) => contractApproval(d, d.answers).stage);
    return {
      contractObjections: stages.filter((s) => s === 'OBJECTION').length,
      contractsToSign: stages.filter((s) => s === 'READY').length,
      contractsExpired: ends.filter((d) => d < today).length,
      contractsEnding: ends.filter((d) => d >= today && d <= addDays(today, CONTRACT_NOTICE_DAYS)).length,
      warned: warnings.length,
      payrollDraft: drafts.length,
      // Surat terakhir untuk training yang belum berjalan; hilang bila dikirim ulang atau krunya dikeluarkan dari sesi
      trainingDeclined: letters.filter((l) => l.status === TrainingBondStatus.DECLINED && l.session!.participants.some((p) => p.employeeId === l.employeeId)).length,
    };
  }

  /** Karyawan aktif saat ini per jabatan dibanding jumlah ideal; jabatan tanpa keduanya dilewati. */
  private async headcount(outlets: { id: string; name: string }[]) {
    const ids = outlets.map((o) => o.id);
    const [targets, counts, positions] = await Promise.all([
      this.prisma.outletPositionTarget.findMany({ where: { outletId: { in: ids } } }),
      this.prisma.employeeProfile.groupBy({ by: ['outletId', 'positionId'], where: { outletId: { in: ids }, user: { isActive: true } }, _count: { _all: true } }),
      this.prisma.position.findMany({ select: { id: true, title: true } }),
    ]);
    const titleOf = new Map(positions.map((p) => [p.id, p.title]));
    return outlets.map((o) => {
      const rows = new Map<string, { actual: number; ideal: number }>();
      for (const t of targets.filter((t) => t.outletId === o.id)) rows.set(t.positionId, { actual: 0, ideal: t.target });
      for (const c of counts.filter((c) => c.outletId === o.id)) {
        rows.set(c.positionId, { actual: c._count._all, ideal: rows.get(c.positionId)?.ideal ?? 0 });
      }
      const list = [...rows]
        .map(([positionId, v]) => ({ positionId, title: titleOf.get(positionId) ?? '-', ...v }))
        .sort((a, b) => a.actual - a.ideal - (b.actual - b.ideal) || a.title.localeCompare(b.title, 'id'));
      return {
        outletId: o.id,
        name: o.name,
        actual: list.reduce((n, p) => n + p.actual, 0),
        ideal: list.reduce((n, p) => n + p.ideal, 0),
        positions: list,
      };
    });
  }

  /** Karyawan keluar (hari terakhir kerja di rentang) ÷ rata-rata jumlah karyawan awal & akhir rentang. */
  private async turnover(outletIds: string[], from: string, to: string) {
    const notCancelled = { status: { not: ExitStatus.CANCELLED } };
    const exits = await this.prisma.employeeExit.count({
      where: { ...notCancelled, lastWorkingDate: { gte: toDateOnly(from), lte: toDateOnly(to) }, employee: { outletId: { in: outletIds } } },
    });
    // Bekerja pada tanggal d: sudah masuk dan belum lewat hari terakhir kerja
    const workingOn = (d: string) =>
      this.prisma.employeeProfile.count({
        where: {
          outletId: { in: outletIds },
          joinDate: { lte: toDateOnly(d) },
          OR: [{ exits: { none: notCancelled } }, { exits: { some: { ...notCancelled, lastWorkingDate: { gte: toDateOnly(d) } } } }],
        },
      });
    const [atStart, atEnd] = await Promise.all([workingOn(from), workingOn(to)]);
    const average = (atStart + atEnd) / 2;
    return { exits, averageHeadcount: average, percent: average ? Math.round((exits / average) * 1000) / 10 : 0 };
  }

  /** Hari istirahat telat kembali dan denda (rumus gaji), dengan 5 kru terbanyak. */
  private async breaksOver(outletIds: string[], from: string, to: string) {
    const per = new Map<string, { days: number; lateMinutes: number; penalty: number }>();
    const byDay = new Map<string, number>();
    const byOutlet = new Map<string, { days: number; penalty: number }>();
    for (const outletId of outletIds) {
      for (const [key, day] of await this.breakRecap.dayFines(outletId, from, to)) {
        if (day.lateMinutes <= 0) continue;
        const [employeeId, ymd] = key.split('|');
        const cur = per.get(employeeId) ?? { days: 0, lateMinutes: 0, penalty: 0 };
        per.set(employeeId, { days: cur.days + 1, lateMinutes: cur.lateMinutes + day.lateMinutes, penalty: cur.penalty + day.penalty });
        byDay.set(ymd, (byDay.get(ymd) ?? 0) + 1);
        const o = byOutlet.get(outletId) ?? { days: 0, penalty: 0 };
        byOutlet.set(outletId, { days: o.days + 1, penalty: o.penalty + day.penalty });
      }
    }
    const names = new Map(
      (await this.prisma.employeeProfile.findMany({ where: { id: { in: [...per.keys()] } }, select: { id: true, fullName: true, outlet: { select: { name: true } } } })).map((e) => [e.id, e]),
    );
    const top = [...per]
      .map(([employeeId, v]) => ({ employeeId, fullName: names.get(employeeId)?.fullName ?? '-', outlet: names.get(employeeId)?.outlet.name ?? '', ...v }))
      .sort((a, b) => b.days - a.days || b.lateMinutes - a.lateMinutes)
      .slice(0, 5);
    const all = [...per.values()];
    return { days: all.reduce((n, v) => n + v.days, 0), penalty: all.reduce((n, v) => n + v.penalty, 0), top, byDay, byOutlet };
  }

  /** Isi kalender dasbor: sesi pelatihan, kuis yang sudah terbit, pendampingan, dan hari libur. */
  async calendar(actor: AuthUser, from?: string, to?: string, outletId?: string): Promise<CalendarEvent[]> {
    if (!from || !to) throw new BadRequestException('Isi rentang tanggal (from, to)');
    parseDateParam(from);
    parseDateParam(to);
    if (from > to || daysInclusive(from, to) > MAX_RANGE_DAYS) throw new BadRequestException(`Rentang tanggal 1 sampai ${MAX_RANGE_DAYS} hari`);
    const scope = scopedOutletId(actor, outletId || undefined);
    const range = { gte: toDateOnly(from), lte: toDateOnly(to) };
    // Akses Pendampingan bisa dicabut di Matriks Peran; Super Admin selalu boleh
    const canCoach = actor.role === 'SUPER_ADMIN' || roleAccess.get(actor.role, 'coaching', false) !== false;
    const [sessions, quizzes, coaching, holidays] = await Promise.all([
      this.prisma.trainingSession.findMany({
        where: { date: range, status: { not: TrainingSessionStatus.CANCELLED }, ...(scope && { participants: { some: { employee: { outletId: scope } } } }) },
        orderBy: { startTime: 'asc' },
        select: {
          id: true, title: true, date: true, startTime: true, endTime: true, mode: true, location: true, trainerName: true, status: true,
          _count: { select: { participants: scope ? { where: { employee: { outletId: scope } } } : true } },
        },
      }),
      this.prisma.weeklyQuiz.findMany({
        where: { isPublished: true, weekStart: { lte: range.lte }, deadline: { gte: range.gte } },
        select: { id: true, title: true, weekStart: true, deadline: true, _count: { select: { questions: true, attempts: scope ? { where: { employee: { outletId: scope } } } : true } } },
      }),
      canCoach
        ? this.prisma.coachingSession.findMany({
            where: { scheduledDate: range, status: { not: CoachingStatus.CANCELLED }, ...(scope && { outletId: scope }) },
            select: { id: true, topic: true, scheduledDate: true, status: true, employee: { select: { fullName: true } }, outlet: { select: { name: true } } },
          })
        : [],
      this.prisma.publicHoliday.findMany({ where: { date: range } }),
    ]);
    const ymd = (d: Date) => d.toISOString().slice(0, 10);
    const today = businessDateString();
    const oneDay = (d: Date) => ({ start: ymd(d), end: ymd(d) });
    const events: CalendarEvent[] = [
      ...holidays.map((h) => ({ id: h.id, kind: 'HOLIDAY' as const, title: h.name, ...oneDay(h.date), detail: 'Hari libur', done: false })),
      ...sessions.map((s) => ({
        id: s.id, kind: 'TRAINING' as const, title: s.title, ...oneDay(s.date), done: s.status === TrainingSessionStatus.DONE,
        detail: `${s.startTime} s.d. ${s.endTime} · ${s.trainerName} · ${s._count.participants} peserta · ${s.mode === 'ONLINE' ? 'Online' : s.location || 'Lokasi belum diisi'}`,
      })),
      ...quizzes.map((q) => ({
        id: q.id, kind: 'QUIZ' as const, title: q.title, start: ymd(q.weekStart), end: ymd(q.deadline), done: ymd(q.deadline) < today,
        detail: `${q._count.questions} soal · ${q._count.attempts} kru sudah mengerjakan`,
      })),
      ...coaching.map((c) => ({
        id: c.id, kind: 'COACHING' as const, title: c.topic, ...oneDay(c.scheduledDate), done: c.status === CoachingStatus.DONE,
        detail: `${c.employee.fullName} · ${c.outlet.name}`,
      })),
    ];
    return events.sort((a, b) => a.start.localeCompare(b.start));
  }

  /** KPI periode gaji yang bersinggungan dengan rentang (periode berjalan ikut, dihitung s.d. hari ini). */
  private async kpi(outlets: { id: string; name: string; payrollCutoffDay: number }[], from: string, to: string) {
    const rows: { employeeId: string; fullName: string; outletId: string; outlet: string; score: number; grade: string | null; complete: boolean; attended: boolean }[] = [];
    const byOutlet: { outletId: string; name: string; average: number | null; crew: number }[] = [];
    const periods = new Set<string>();
    for (const o of outlets) {
      const scores = new Map<string, { fullName: string; sum: number; n: number; grade: string | null; complete: boolean; attended: boolean }>();
      let [y, m] = from.split('-').map(Number);
      for (;;) {
        const p = payrollPeriod(y, m, o.payrollCutoffDay);
        if (p.start > to) break;
        if (p.end >= from) {
          periods.add(`${p.start}|${p.end}`);
          for (const k of await this.payroll.kpiFor(o, y, m)) {
            const cur = scores.get(k.employeeId) ?? { fullName: k.fullName, sum: 0, n: 0, grade: null, complete: true, attended: false };
            scores.set(k.employeeId, { fullName: k.fullName, sum: cur.sum + k.score, n: cur.n + 1, grade: k.grade, complete: cur.complete && k.complete, attended: cur.attended || k.attended });
          }
        }
        [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
      }
      const list = [...scores].map(([employeeId, v]) => ({ employeeId, fullName: v.fullName, outletId: o.id, outlet: o.name, score: Math.round((v.sum / v.n) * 10) / 10, grade: v.grade, complete: v.complete, attended: v.attended }));
      rows.push(...list);
      const complete = list.filter((r) => r.complete);
      byOutlet.push({ outletId: o.id, name: o.name, average: complete.length ? Math.round((complete.reduce((n, r) => n + r.score, 0) / complete.length) * 10) / 10 : null, crew: list.length });
    }
    return {
      periods: [...periods].map((p) => ({ start: p.split('|')[0], end: p.split('|')[1] })),
      byOutlet: byOutlet.sort((a, b) => (b.average ?? -1) - (a.average ?? -1)),
      // Semua kru: dasbor menyusun peringkat dan sebaran nilainya, termasuk saringan per outlet
      crew: rows.sort((a, b) => b.score - a.score || a.fullName.localeCompare(b.fullName, 'id')),
    };
  }
}
