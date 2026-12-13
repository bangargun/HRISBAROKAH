import { BadRequestException, Injectable } from '@nestjs/common';
import { ExitStatus, OutletKind, TrainingSessionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { addDays, businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { AttendanceService, DayCounts } from '../attendance/attendance.service';
import { BreakRecapService } from '../breaks/break-recap.service';
import { PayrollService } from '../payroll/payroll.service';
import { payrollPeriod } from '../payroll/payroll.calculator';

const MAX_RANGE_DAYS = 93;
const daysInclusive = (from: string, to: string) => Math.round((toDateOnly(to).getTime() - toDateOnly(from).getTime()) / 86_400_000) + 1;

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

    const [headcount, daysNow, daysPrev, turnoverNow, turnoverPrev, turnoverByOutlet, breaksNow, breaksPrev, trainings, kpi] = await Promise.all([
      this.headcount(outlets),
      this.attendance.dayKindCounts(ids, from, to),
      this.attendance.dayKindCounts(ids, prevFrom, prevTo),
      this.turnover(ids, from, to),
      this.turnover(ids, prevFrom, prevTo),
      Promise.all(ids.map((id) => this.turnover([id], from, to))),
      this.breaksOver(ids, from, to),
      this.breaksOver(ids, prevFrom, prevTo),
      this.trainings(scope ? ids : null),
      this.kpi(outlets, from, to),
    ]);
    const now = totals(Object.values(daysNow).flatMap((d) => Object.values(d)));
    const prev = totals(Object.values(daysPrev).flatMap((d) => Object.values(d)));
    const { byDay, byOutlet: breaksByOutlet, ...breaksOver } = breaksNow;

    const daily: ({ date: string; breaksLate: number } & DayCounts)[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      daily.push({ date: d, ...totals(ids.map((id) => daysNow[id]?.[d]).filter((c): c is DayCounts => !!c)), breaksLate: byDay.get(d) ?? 0 });
    }
    const byOutlet = outlets.map((o, i) => {
      const c = totals(Object.values(daysNow[o.id] ?? {}));
      const hc = headcount.find((h) => h.outletId === o.id)!;
      const b = breaksByOutlet.get(o.id) ?? { days: 0, penalty: 0 };
      return {
        outletId: o.id,
        name: o.name,
        attendanceRate: rate(c),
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
      previous: { from: prevFrom, to: prevTo },
      outlets: outlets.map((o) => ({ id: o.id, name: o.name })),
      headcount,
      attendance: { current: { ...now, rate: rate(now) }, previous: { ...prev, rate: rate(prev) } },
      absence: { current: { absent: now.absent, leave: now.leave, off: now.off }, previous: { absent: prev.absent, leave: prev.leave, off: prev.off } },
      turnover: { current: turnoverNow, previous: turnoverPrev },
      breaksOver: { ...breaksOver, previousDays: breaksPrev.days },
      daily,
      byOutlet,
      trainings,
      kpi,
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

  /** Sesi training dari hari ini ke depan; dengan filter cabang hanya sesi yang diikuti kru cabang itu. */
  private async trainings(outletIds: string[] | null) {
    const sessions = await this.prisma.trainingSession.findMany({
      where: { date: { gte: toDateOnly(businessDateString()) }, status: TrainingSessionStatus.PLANNED },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
      take: 40,
      select: {
        id: true,
        title: true,
        date: true,
        startTime: true,
        endTime: true,
        mode: true,
        location: true,
        trainerName: true,
        participants: { select: { employee: { select: { outletId: true } } } },
      },
    });
    return sessions
      .map(({ participants, date, ...s }) => ({
        ...s,
        date: date.toISOString().slice(0, 10),
        participants: participants.filter((p) => !outletIds || outletIds.includes(p.employee.outletId)).length,
      }))
      .filter((s) => !outletIds || s.participants > 0)
      .slice(0, 8);
  }

  /** KPI periode gaji yang bersinggungan dengan rentang (periode berjalan ikut, dihitung s.d. hari ini). */
  private async kpi(outlets: { id: string; name: string; payrollCutoffDay: number }[], from: string, to: string) {
    const rows: { employeeId: string; fullName: string; outlet: string; score: number; grade: string | null; complete: boolean }[] = [];
    const byOutlet: { outletId: string; name: string; average: number | null; crew: number }[] = [];
    const periods = new Set<string>();
    for (const o of outlets) {
      const scores = new Map<string, { fullName: string; sum: number; n: number; grade: string | null; complete: boolean }>();
      let [y, m] = from.split('-').map(Number);
      for (;;) {
        const p = payrollPeriod(y, m, o.payrollCutoffDay);
        if (p.start > to) break;
        if (p.end >= from) {
          periods.add(`${p.start}|${p.end}`);
          for (const k of await this.payroll.kpiFor(o, y, m)) {
            const cur = scores.get(k.employeeId) ?? { fullName: k.fullName, sum: 0, n: 0, grade: null, complete: true };
            scores.set(k.employeeId, { fullName: k.fullName, sum: cur.sum + k.score, n: cur.n + 1, grade: k.grade, complete: cur.complete && k.complete });
          }
        }
        [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
      }
      const list = [...scores].map(([employeeId, v]) => ({ employeeId, fullName: v.fullName, outlet: o.name, score: Math.round((v.sum / v.n) * 10) / 10, grade: v.grade, complete: v.complete }));
      rows.push(...list);
      const complete = list.filter((r) => r.complete);
      byOutlet.push({ outletId: o.id, name: o.name, average: complete.length ? Math.round((complete.reduce((n, r) => n + r.score, 0) / complete.length) * 10) / 10 : null, crew: list.length });
    }
    // Nomor peringkat hanya untuk KPI lengkap
    const ranked = rows.filter((r) => r.complete).sort((a, b) => b.score - a.score || a.fullName.localeCompare(b.fullName, 'id'));
    const ranking = ranked.map((r, i) => ({ ...r, rank: i + 1 }));
    return {
      periods: [...periods].map((p) => ({ start: p.split('|')[0], end: p.split('|')[1] })),
      byOutlet: byOutlet.sort((a, b) => (b.average ?? -1) - (a.average ?? -1)),
      ranking: ranking.slice(0, 10),
      bottom: ranking.length > 10 ? ranking.slice(-5).reverse() : [],
      incomplete: rows.length - ranked.length,
    };
  }
}
