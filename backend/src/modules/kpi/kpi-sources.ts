import { ExitStatus, InspectionStatus, OutletKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PayrollService } from '../payroll/payroll.service';
import { addDays, businessDateString, daysBetween } from '../../common/utils/business-date.util';
import { matchShops } from '../outlet-sales/match-shops';
import { MrisClient, MrisSales } from '../outlet-sales/mris.client';
import { TasksService } from '../tasks/tasks.service';
import { AutoKey, SCORECARDS } from './kpi.defaults';

/** Omzet hari yang sudah selesai; `total` null disertai sebabnya di `note`. */
export interface Omzet { total: number | null; note: string | null; days: number; daysInMonth: number }

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : null);

/** Gaji kotor: semua pendapatan dikurangi potongan tidak masuk (bukan kasbon/denda, itu bukan biaya perusahaan). */
const EARNINGS = ['basicSalary', 'mealAllowance', 'tenureAllowance', 'familyAllowance', 'attendanceAllowance', 'serviceCharge', 'overtimePay',
  'bonusIncentive', 'otherEarning', 'transportAllowance', 'monthlyBonus', 'dailyBonus', 'cashOvertime'] as const;
const NOT_PAID = ['unpaidDeduction', 'officeAbsentDeduction'] as const;

/**
 * Capaian indikator otomatis dari data HRIS untuk satu bulan; `outletId` null = semua cabang resto aktif.
 * Hasil disimpan per permintaan (memo) karena ringkasan menghitung banyak scorecard sekaligus.
 */
export class KpiSources {
  private memo = new Map<string, Promise<number | null>>();
  private outletsP?: Promise<{ id: string; name: string }[]>;
  private salesP?: Promise<MrisSales | string>;
  private discipline = new Map<string, Promise<number[]>>();

  constructor(private prisma: PrismaService, private payroll: PayrollService, private mris: MrisClient, private tasks: TasksService, private year: number, private month: number) {}

  private get start() { return new Date(Date.UTC(this.year, this.month - 1, 1)); }
  private get end() { return new Date(Date.UTC(this.year, this.month, 0)); }

  outlets() {
    this.outletsP ??= this.prisma.outlet.findMany({ where: { kind: OutletKind.RESTO, isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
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

  /** Penjualan bulan ini dari MRIS, atau pesan kenapa tidak terbaca. Satu permintaan untuk semua cabang. */
  private sales() {
    const ymd = (d: Date) => d.toISOString().slice(0, 10);
    this.salesP ??= this.mris.sales(ymd(this.start), ymd(this.end)).catch((e: Error) => e.message);
    return this.salesP;
  }

  /** Omzet cabang (atau semua cabang yang terbaca) untuk hari yang sudah selesai. Hari penjualan ikut MRIS: 02.00 sampai 02.00. */
  async omzet(outletId: string | null): Promise<Omzet> {
    const daysInMonth = this.end.getUTCDate();
    const sales = await this.sales();
    if (typeof sales === 'string') return { total: null, note: sales, days: 0, daysInMonth };
    const start = this.start.toISOString().slice(0, 10);
    const until = addDays(sales.today, -1);
    const days = until < start ? 0 : Math.min(daysInMonth, daysBetween(start, until) + 1);
    if (!days) return { total: null, note: 'Belum ada hari penjualan yang selesai di bulan ini', days, daysInMonth };
    const shops = matchShops(sales.outlets, await this.outlets()).filter((s) => s.outletId && (!outletId || s.outletId === outletId));
    const names = new Set(shops.map((s) => s.mris));
    const total = sales.days.reduce((n, d) => (names.has(d.outlet) && d.date <= until ? n + d.total : n), 0);
    // Nol berarti tidak tercatat, bukan capaian 0
    return total > 0 ? { total, note: null, days, daysInMonth } : { total: null, note: 'Tidak ada penjualan atas nama cabang ini di MRIS', days, daysInMonth };
  }

  /** Sebab capaian kosong, untuk indikator yang bergantung pada omzet. */
  async note(key: AutoKey, outletId: string | null) {
    if (key === 'HEAD_TASKS') return 'Belum ada tugas yang dinilai SPV bulan ini';
    if (key !== 'OMZET' && key !== 'LABOR_COST') return null;
    const { note } = await this.omzet(outletId);
    return note ?? (key === 'LABOR_COST' ? 'Gaji bulan ini belum dihitung' : null);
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
      case 'HEAD_TASKS': {
        const [from, to, today] = [this.start.toISOString().slice(0, 10), this.end.toISOString().slice(0, 10), businessDateString()];
        return from > today ? null : this.tasks.headTaskScore(outletIds, from, to < today ? to : today);
      }
      case 'KPI_REVIEW': {
        const final = await this.prisma.kpiSheet.count({ where: { year: this.year, month: this.month, status: 'FINAL' } });
        return pct(final, (await this.outlets()).length + SCORECARDS.length - 1);
      }
      case 'OMZET':
        return (await this.omzet(outletId)).total;
      case 'LABOR_COST': {
        // Hanya cabang yang omzetnya terbaca, agar gaji dan omzet dari cabang yang sama
        const read = await Promise.all(outletIds.map(async (id) => ({ id, ...(await this.omzet(id)) })));
        const known = read.filter((o) => o.total !== null);
        if (!known.length) return null;
        const running = known[0].days < known[0].daysInMonth;
        const groups = await this.prisma.payroll.groupBy({
          by: ['periodStart', 'periodEnd'],
          where: { outletId: { in: known.map((o) => o.id) }, periodYear: this.year, periodMonth: this.month },
          _sum: Object.fromEntries([...EARNINGS, ...NOT_PAID].map((f) => [f, true])) as Record<(typeof EARNINGS)[number] | (typeof NOT_PAID)[number], true>,
        });
        if (!groups.length) return null;
        const today = businessDateString();
        let cost = 0;
        for (const g of groups) {
          const s = g._sum as Record<string, unknown>;
          const sum = EARNINGS.reduce((n, f) => n + Number(s[f] ?? 0), 0) - NOT_PAID.reduce((n, f) => n + Number(s[f] ?? 0), 0);
          const [from, to] = [g.periodStart, g.periodEnd].map((d) => d.toISOString().slice(0, 10));
          const elapsed = daysBetween(from, today < to ? today : to) + 1;
          // Bulan berjalan: gaji dan omzet sama-sama disetarakan ke satu bulan penuh
          cost += running && elapsed > 0 ? (sum * (daysBetween(from, to) + 1)) / elapsed : sum;
        }
        const omzet = known.reduce((n, o) => n + (running ? (o.total! * o.daysInMonth) / o.days : o.total!), 0);
        return round1((cost / omzet) * 100);
      }
    }
  }
}
