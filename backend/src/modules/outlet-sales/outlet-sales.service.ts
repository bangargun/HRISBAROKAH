import { BadRequestException, Injectable } from '@nestjs/common';
import { OutletKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, allowedOutlets } from '../../common/utils/outlet-scope.util';
import { addDays, parseDateParam } from '../../common/utils/business-date.util';
import { AttendanceService } from '../attendance/attendance.service';
import { KpiService } from '../kpi/kpi.service';
import { MrisClient, MrisDay } from './mris.client';
import { Period, Span, addMonths, customPeriod, daysIn, length, month, monthOf, standardPeriods, total, weekday } from './sales-periods';

const MAX_SPAN = 186;
/** Outlet baru dikenali dari tidak adanya penjualan selama dua minggu sebelum masa pembanding. */
const LOOKBACK = 14;

export interface Shop { mris: string; outletId: string | null; name: string }

/** Penjualan outlet untuk Dasbor. Omzet dihitung MRIS; di sini hanya dijumlah per periode dan digabung data HRIS. */
@Injectable()
export class OutletSalesService {
  constructor(
    private prisma: PrismaService,
    private mris: MrisClient,
    private attendance: AttendanceService,
    private kpi: KpiService,
  ) {}

  /** Lima periode tetap (dan satu rentang pilihan), masing-masing dengan pembandingnya, per outlet. */
  async overview(actor: AuthUser, from?: string, to?: string) {
    const custom = from || to ? span(from, to) : null;
    // Tanggal "hari ini" milik MRIS (berganti pukul 02.00), jadi ditanyakan dulu bersama rincian jam 8 hari terakhir
    const calendar = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const recent = await this.mris.sales(addDays(calendar, -9), calendar, true);
    const { today } = recent;
    if (custom && custom.from > today) throw new BadRequestException('Tanggal awal belum terjadi');
    const periods = standardPeriods(today);
    const earliest = addDays(periods[4].prev.from, -LOOKBACK);
    const chosen = custom && customPeriod(custom, today);
    const [main, extra] = await Promise.all([
      this.mris.sales(earliest, today),
      chosen && this.mris.sales(addDays(chosen.prev.from, -LOOKBACK), chosen.to),
    ]);
    const shops = await this.shops(actor, main.outlets);
    const hours = (date: string, shop: Shop) => recent.days.find((d) => d.date === date && d.outlet === shop.mris)?.hours ?? null;
    const build = (p: Period, days: MrisDay[]) => ({
      ...p,
      outlets: shops.map((s) => {
        const mine = days.filter((d) => d.outlet === s.mris);
        const first = mine.reduce<string | null>((f, d) => (!f || d.date < f ? d.date : f), null);
        return {
          ...s,
          current: total(mine, p),
          count: mine.reduce((n, d) => n + (d.date >= p.from && d.date <= p.to ? d.count : 0), 0),
          // Outlet yang baru tercatat setelah masa pembanding dimulai tidak dibandingkan
          previous: first && first <= p.prev.from ? total(mine, p.prev, p.partial) : null,
          days: listDays(p).map((date) => mine.find((d) => d.date === date)?.total ?? 0),
          previousDays: listDays(p.prev).map((date) => mine.find((d) => d.date === date)?.total ?? 0),
          ...(p.key === 'today' || p.key === 'yesterday' ? { hours: hours(p.from, s), previousHours: hours(p.prev.from, s) } : {}),
        };
      }),
    });
    return {
      today,
      asOf: main.asOf,
      periods: [...periods.map((p) => build(p, main.days)), ...(chosen ? [build(chosen, extra!.days)] : [])],
    };
  }

  /** Dua rentang bebas berdampingan, dan rata-rata tiap hari (Senin sampai Minggu) di rentang A. */
  async compare(actor: AuthUser, q: { aFrom?: string; aTo?: string; bFrom?: string; bTo?: string }) {
    const a = span(q.aFrom, q.aTo);
    const b = span(q.bFrom, q.bTo);
    const [sa, sb] = await Promise.all([this.mris.sales(a.from, a.to), this.mris.sales(b.from, b.to)]);
    const shops = await this.shops(actor, sa.outlets);
    const { today } = sa;
    const elapsed = (s: Span) => (s.from > today ? 0 : length({ from: s.from, to: s.to > today ? today : s.to }));
    return {
      today,
      a: { ...a, days: elapsed(a) },
      b: { ...b, days: elapsed(b) },
      outlets: shops.map((s) => {
        const mine = sa.days.filter((d) => d.outlet === s.mris);
        return {
          ...s,
          a: total(mine, a),
          b: total(sb.days.filter((d) => d.outlet === s.mris), b),
          // Hari yang masih berjalan belum utuh, jadi tidak masuk rata-rata
          weekdays: Array.from({ length: 7 }, (_, w) => {
            const same = mine.filter((d) => d.date < today && weekday(d.date) === w);
            return same.length ? Math.round(same.reduce((n, d) => n + d.total, 0) / same.length) : null;
          }),
        };
      }),
    };
  }

  async prices(actor: AuthUser, from?: string, to?: string) {
    const s = span(from, to);
    const data = await this.mris.prices(s.from, s.to);
    const shops = await this.shops(actor, data.outlets);
    return {
      ...s,
      outlets: shops,
      items: data.items
        .map((i) => ({ ...i, outlets: i.outlets.filter((o) => shops.some((x) => x.mris === o.outlet)) }))
        .filter((i) => i.outlets.length > 0),
    };
  }

  /** Rapor bulan berjalan sampai kemarin (hari yang sudah tutup), seperti rapor bulanan MRIS. */
  async report(actor: AuthUser) {
    const calendar = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const { today } = await this.mris.sales(addDays(calendar, -9), calendar, true);
    const until = addDays(today, -1);
    const cur = monthOf(until);
    const months = [addMonths(cur, -2), addMonths(cur, -1), cur];
    const dayOfMonth = Number(until.slice(8));
    const now = { from: `${cur}-01`, to: until };
    const before = { from: month(months[1]).from, to: addDays(month(months[1]).from, Math.min(dayOfMonth, daysIn(months[1])) - 1) };
    const [year, monthNo] = cur.split('-').map(Number);
    const sales = await this.mris.sales(addDays(month(months[0]).from, -LOOKBACK), until);
    const shops = await this.shops(actor, sales.outlets);
    const ids = shops.flatMap((s) => (s.outletId ? [s.outletId] : []));
    const [attendance, kpi] = await Promise.all([this.attendance.dayKindCounts(ids, now.from, until), this.kpi.summary(actor, year, monthNo)]);
    return {
      until, months, dayOfMonth, daysInMonth: daysIn(cur), previous: before,
      outlets: shops.map((s) => {
        const mine = sales.days.filter((d) => d.outlet === s.mris);
        const first = mine.reduce<string | null>((f, d) => (!f || d.date < f ? d.date : f), null);
        const current = total(mine, now);
        const att = Object.values((s.outletId && attendance[s.outletId]) || {}).reduce((t, d) => ({ present: t.present + d.present, late: t.late + d.late, absent: t.absent + d.absent }), { present: 0, late: 0, absent: 0 });
        const score = kpi.outlets.find((o) => o.scopeId === s.outletId);
        return {
          ...s,
          months: months.map((m) => (first && first <= month(m).to ? total(mine, month(m)) : null)),
          current,
          previous: first && first <= before.from ? total(mine, before) : null,
          // Outlet yang mulai di tengah bulan diproyeksikan dari hari sejak dibuka
          projection: Math.round(current + (current / length({ from: first && first > now.from ? first : now.from, to: until })) * (daysIn(cur) - dayOfMonth)),
          attendanceRate: att.present + att.absent ? Math.round((att.present / (att.present + att.absent)) * 1000) / 10 : null,
          late: s.outletId ? att.late : null,
          kpi: score ? { score: score.score, grade: score.grade } : null,
        };
      }),
    };
  }

  /** Pasangkan nama outlet MRIS dengan cabang HRIS: nama sama, atau nama HRIS diawali nama MRIS (mis. ditambah kota). */
  private async shops(actor: AuthUser, names: string[]): Promise<Shop[]> {
    const outlets = await this.prisma.outlet.findMany({ where: { kind: OutletKind.RESTO, isActive: true }, select: { id: true, name: true } });
    const allowed = allowedOutlets(actor);
    return matchShops(names, outlets)
      .filter((s) => !allowed || (s.outletId && allowed.includes(s.outletId)))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }
}

export function matchShops(names: string[], outlets: { id: string; name: string }[]): Shop[] {
  const norm = (s: string) => s.toUpperCase().replace(/\s+/g, ' ').trim();
  return names.map((mris) => {
    const n = norm(mris);
    const same = outlets.filter((o) => norm(o.name) === n);
    const hits = same.length ? same : outlets.filter((o) => norm(o.name).startsWith(`${n} `));
    // Dua cabang yang sama-sama cocok tidak ditebak: angkanya tetap tampil dengan nama MRIS
    return hits.length === 1 ? { mris, outletId: hits[0].id, name: hits[0].name } : { mris, outletId: null, name: mris };
  });
}

function span(from?: string, to?: string): Span {
  if (!from || !to) throw new BadRequestException('Isi tanggal dari dan sampai');
  const s = { from: parseDateParam(from), to: parseDateParam(to) };
  if (s.from > s.to) throw new BadRequestException('Tanggal awal harus sebelum tanggal akhir');
  if (length(s) > MAX_SPAN) throw new BadRequestException(`Rentang maksimal ${MAX_SPAN} hari`);
  return s;
}

function listDays(s: Span) {
  const out: string[] = [];
  for (let d = s.from; d <= s.to; d = addDays(d, 1)) out.push(d);
  return out;
}
