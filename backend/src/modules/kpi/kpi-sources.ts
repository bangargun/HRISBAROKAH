import { ExitStatus, InspectionStatus, OutletKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PayrollService } from '../payroll/payroll.service';
import { AutoKey, OUTLET_SCORECARD, SCORECARDS } from './kpi.defaults';

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : null);

/** Gaji kotor: semua pendapatan dikurangi potongan tidak masuk (bukan kasbon/denda, itu bukan biaya perusahaan). */
const EARNINGS = ['basicSalary', 'mealAllowance', 'tenureAllowance', 'familyAllowance', 'attendanceAllowance', 'serviceCharge', 'overtimePay',
  'bonusIncentive', 'otherEarning', 'transportAllowance', 'monthlyBonus', 'dailyBonus'] as const;
const NOT_PAID = ['unpaidDeduction', 'officeAbsentDeduction'] as const;

/**
 * Capaian indikator otomatis dari data HRIS untuk satu bulan; `outletId` null = semua cabang resto aktif.
 * Hasil disimpan per permintaan (memo) karena ringkasan menghitung banyak scorecard sekaligus.
 */
export class KpiSources {
  private memo = new Map<string, Promise<number | null>>();
  private outletsP?: Promise<{ id: string }[]>;
  private discipline = new Map<string, Promise<number[]>>();

  constructor(private prisma: PrismaService, private payroll: PayrollService, private year: number, private month: number) {}

  private get start() { return new Date(Date.UTC(this.year, this.month - 1, 1)); }
  private get end() { return new Date(Date.UTC(this.year, this.month, 0)); }

  outlets() {
    this.outletsP ??= this.prisma.outlet.findMany({ where: { kind: OutletKind.RESTO, isActive: true }, select: { id: true }, orderBy: { name: 'asc' } });
    return this.outletsP;
  }

  value(key: AutoKey, outletId: string | null): Promise<number | null> {
    const k = `${key}|${outletId ?? '*'}`;
    if (!this.memo.has(k)) this.memo.set(k, this.compute(key, outletId));
    return this.memo.get(k)!;
  }

  /** Disiplin masuk tiap kru satu cabang (rumus KPI kru di penggajian), disimpan agar tidak dihitung dua kali. */
  private disciplineOf(outletId: string) {
    if (!this.discipline.has(outletId)) {
      this.discipline.set(outletId, this.payroll.kpi({ outletId, year: this.year, month: this.month })
        .then((l) => l.rows.map((r) => r.kpi.disciplineIn).filter((v): v is number => v !== null)));
    }
    return this.discipline.get(outletId)!;
  }

  /** Omzet aktual dari isian "Pencapaian omzet" (kode OMZET) scorecard Kepala Outlet. */
  async omzet(outletId: string | null) {
    const ids = outletId ? [outletId] : (await this.outlets()).map((o) => o.id);
    const rows = await this.prisma.kpiEntry.findMany({
      where: { scopeId: { in: ids }, year: this.year, month: this.month, actual: { not: null }, indicator: { scorecard: OUTLET_SCORECARD, code: 'OMZET', active: true } },
      select: { actual: true },
    });
    const sum = rows.reduce((s, r) => s + Number(r.actual), 0);
    return rows.length ? sum : null;
  }

  private async compute(key: AutoKey, outletId: string | null): Promise<number | null> {
    const outletIds = outletId ? [outletId] : (await this.outlets()).map((o) => o.id);
    const inMonth = { gte: this.start, lte: this.end };
    switch (key) {
      case 'OUTLET_COUNT':
        return (await this.outlets()).length;
      case 'INSPECTION_SCORE': {
        const r = await this.prisma.outletInspection.aggregate({
          where: { outletId: { in: outletIds }, status: InspectionStatus.DONE, scheduledDate: inMonth, score: { not: null } },
          _avg: { score: true },
        });
        return r._avg.score === null ? null : round1(r._avg.score);
      }
      case 'AUDIT_COMPLETION': {
        const base = { outletId: { in: outletIds }, scheduledDate: inMonth };
        const [done, planned] = await Promise.all([
          this.prisma.outletInspection.count({ where: { ...base, status: InspectionStatus.DONE } }),
          this.prisma.outletInspection.count({ where: { ...base, status: { not: InspectionStatus.CANCELLED } } }),
        ]);
        return pct(done, planned);
      }
      case 'DISCIPLINE': {
        const values = (await Promise.all(outletIds.map((id) => this.disciplineOf(id)))).flat();
        return values.length ? round1(values.reduce((s, v) => s + v, 0) / values.length) : null;
      }
      case 'TRAINING': {
        const where = { employee: { outletId: { in: outletIds }, user: { isActive: true } } };
        const [done, total] = await Promise.all([
          this.prisma.trainingProgress.count({ where: { ...where, isCompleted: true } }),
          this.prisma.trainingProgress.count({ where }),
        ]);
        return pct(done, total);
      }
      case 'DAILY_REPORT': {
        const today = new Date();
        const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
        if (this.start.getTime() > todayUtc) return null;
        const lastDay = Math.min(this.end.getTime(), todayUtc);
        const elapsed = Math.round((lastDay - this.start.getTime()) / 86_400_000) + 1;
        const days = await this.prisma.dailyReportPhoto.groupBy({ by: ['outletId', 'date'], where: { outletId: { in: outletIds }, date: inMonth } });
        return pct(days.length, elapsed * outletIds.length);
      }
      case 'TURNOVER': {
        const [left, active] = await Promise.all([
          this.prisma.employeeExit.count({ where: { lastWorkingDate: inMonth, status: { not: ExitStatus.CANCELLED }, employee: { outletId: { in: outletIds } } } }),
          this.prisma.employeeProfile.count({ where: { outletId: { in: outletIds }, user: { isActive: true } } }),
        ]);
        return pct(left, active + left);
      }
      case 'KPI_REVIEW': {
        const final = await this.prisma.kpiSheet.count({ where: { year: this.year, month: this.month, status: 'FINAL' } });
        return pct(final, (await this.outlets()).length + SCORECARDS.length - 1);
      }
      case 'LABOR_COST': {
        const omzet = await this.omzet(outletId);
        if (!omzet) return null;
        const r = await this.prisma.payroll.aggregate({
          where: { outletId: { in: outletIds }, periodYear: this.year, periodMonth: this.month },
          _count: { _all: true },
          _sum: Object.fromEntries([...EARNINGS, ...NOT_PAID].map((f) => [f, true])) as Record<(typeof EARNINGS)[number] | (typeof NOT_PAID)[number], true>,
        });
        if (!r._count._all) return null;
        const s = r._sum as Record<string, unknown>;
        const cost = EARNINGS.reduce((n, f) => n + Number(s[f] ?? 0), 0) - NOT_PAID.reduce((n, f) => n + Number(s[f] ?? 0), 0);
        return round1((cost / omzet) * 100);
      }
    }
  }
}
