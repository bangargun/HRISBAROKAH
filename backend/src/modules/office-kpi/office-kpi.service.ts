import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { ManualDayKind, ManualDayReason, OutletKind, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { awayDays } from '../../common/utils/away-days.util';
import { addDays, businessDateString, businessDateTime, businessDayRange, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';
import { AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { CREW_MIN_FILLED, CrewPart, weightedScore } from '../crew-kpi/crew-kpi.rules';
import { kpiGrade } from '../kpi/kpi.score';
import { matchShops } from '../outlet-sales/match-shops';
import { MrisClient, MrisReports } from '../outlet-sales/mris.client';
import { payrollMonthOf, payrollPeriod } from '../payroll/payroll.calculator';
import { MUSLIM, WorshipService } from '../worship/worship.service';
import { SaveOfficeKpiDto } from './office-kpi.dto';
import { DEFAULT_OFFICE_WEIGHTS, DayState, OFFICE_KPI_KEYS, OfficeDay, OfficeKpiKey, OfficeWeights, OutletDay, attendancePart, doneShare, isOfficeDay, minutesOf, outletDay } from './office-kpi.rules';

const ID = 'default';
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const latest = (...days: string[]) => days.reduce((a, b) => (a > b ? a : b));
const earliest = (...days: string[]) => days.reduce((a, b) => (a < b ? a : b));

/** Asisten SPV Pelayanan bekerja di resto dan tidak dinilai di sini (keputusan pemilik 26 Des 2026). */
const STAFF = { user: { isActive: true, role: { notIn: [UserRole.ASST_SPV_SERVICE, UserRole.SUPER_ADMIN, UserRole.OWNER] } }, outlet: { kind: OutletKind.KANTOR } };
const FIELDS = {
  id: true, fullName: true, religion: true, joinDate: true,
  position: { select: { title: true } },
  outlet: { select: { id: true, payrollCutoffDay: true, prayerCityId: true, latitude: true, longitude: true } },
  officeKpiOutlets: { include: { outlet: { select: { id: true, name: true } } }, orderBy: { outlet: { name: 'asc' as const } } },
};

@Injectable()
export class OfficeKpiService {
  constructor(private prisma: PrismaService, private mris: MrisClient, private worship: WorshipService) {}

  async settings() {
    const row = await this.prisma.officeKpiSetting.findUnique({ where: { id: ID } });
    return {
      minVisitMins: row?.minVisitMins ?? 60,
      visitRadiusM: row?.visitRadiusM ?? 150,
      startDate: row ? ymd(row.startDate) : '2027-01-01',
      updatedByName: row?.updatedByName ?? null,
      weights: { ...DEFAULT_OFFICE_WEIGHTS, ...(row?.weights as Partial<OfficeWeights> | undefined) },
    };
  }

  /** Pengaturan beserta pilihan admin dan resto. */
  async settingsForm() {
    const [settings, staff, outlets] = await Promise.all([
      this.settings(),
      this.prisma.employeeProfile.findMany({
        where: STAFF,
        select: { id: true, fullName: true, position: { select: { title: true } }, officeKpiOutlets: { where: { toDate: null }, select: { outletId: true } } },
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.outlet.findMany({ where: { isActive: true, kind: OutletKind.RESTO }, select: { id: true, name: true, latitude: true, longitude: true }, orderBy: { name: 'asc' } }),
    ]);
    return {
      ...settings,
      staff: staff.map((e) => ({ id: e.id, fullName: e.fullName, position: e.position.title, outletIds: e.officeKpiOutlets.map((o) => o.outletId) })),
      outlets: outlets.map((o) => ({ id: o.id, name: o.name, located: o.latitude !== 0 || o.longitude !== 0 })),
    };
  }

  async save(actor: AuthUser & { profile?: { fullName?: string } | null }, dto: SaveOfficeKpiDto) {
    const weights = Object.fromEntries(OFFICE_KPI_KEYS.map((k) => [k, dto.weights[k]])) as OfficeWeights;
    const total = OFFICE_KPI_KEYS.reduce((n, k) => n + weights[k], 0);
    if (total !== 100) throw new BadRequestException(`Total bobot harus 100% (sekarang ${total}%)`);
    const today = businessDateString();
    const ids = dto.admins.map((a) => a.employeeId);
    const wanted = [...new Set(dto.admins.flatMap((a) => a.outletIds))];
    const [staff, restos] = await Promise.all([
      this.prisma.employeeProfile.count({ where: { ...STAFF, id: { in: ids } } }),
      this.prisma.outlet.count({ where: { id: { in: wanted }, kind: OutletKind.RESTO, isActive: true } }),
    ]);
    if (staff !== new Set(ids).size || ids.length !== staff) throw new BadRequestException('Ada nama yang bukan staf Kantor yang dinilai');
    if (restos !== wanted.length) throw new BadRequestException('Ada resto yang tidak aktif');
    const data = {
      weights: { ...weights }, minVisitMins: dto.minVisitMins, visitRadiusM: dto.visitRadiusM,
      startDate: toDateOnly(parseDateParam(dto.startDate)), updatedByName: actor.profile?.fullName || actor.username,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('office-kpi'))`;
      await tx.officeKpiSetting.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
      for (const a of dto.admins) {
        const current = await tx.officeKpiOutlet.findMany({ where: { employeeId: a.employeeId, toDate: null } });
        const dropped = current.filter((c) => !a.outletIds.includes(c.outletId));
        // Mulai hari ini dilepas; yang baru dipasang hari ini tidak menyisakan riwayat
        await tx.officeKpiOutlet.deleteMany({ where: { id: { in: dropped.filter((c) => ymd(c.fromDate) >= today).map((c) => c.id) } } });
        await tx.officeKpiOutlet.updateMany({ where: { id: { in: dropped.filter((c) => ymd(c.fromDate) < today).map((c) => c.id) } }, data: { toDate: toDateOnly(addDays(today, -1)) } });
        const added = a.outletIds.filter((id) => !current.some((c) => c.outletId === id));
        await tx.officeKpiOutlet.createMany({ data: added.map((outletId) => ({ employeeId: a.employeeId, outletId, fromDate: toDateOnly(today) })) });
      }
    });
    return this.settingsForm();
  }

  // ---------- Nilai ----------

  async list(actor: AuthUser, year?: number, month?: number) {
    const scope = scopedOutletId(actor);
    const staff = await this.prisma.employeeProfile.findMany({
      where: { ...STAFF, ...(scope && { outletId: scope }), officeKpiOutlets: { some: {} } },
      select: FIELDS, orderBy: { fullName: 'asc' },
    });
    const cutoff = staff[0]?.outlet.payrollCutoffDay ?? 31;
    const running = payrollMonthOf(businessDateString(), cutoff);
    const at = year && month ? { year, month } : running;
    return { ...at, running, cutoff, ...(await this.compute(staff, at.year, at.month)) };
  }

  /** Untuk HP: kunjungan hari ini, laporan yang masih ditunggu, dan nilai periode berjalan. */
  async mine(userId: string) {
    const me = await this.prisma.employeeProfile.findFirst({ where: { ...STAFF, userId, officeKpiOutlets: { some: { toDate: null } } }, select: FIELDS });
    if (!me) return { applies: false };
    const today = businessDateString();
    const { year, month } = payrollMonthOf(today, me.outlet.payrollCutoffDay);
    const [{ rows, mrisError, startDate, minVisitMins }, visits, religious] = await Promise.all([
      this.compute([me], year, month),
      this.prisma.officeVisit.findMany({ where: { employeeId: me.id, date: toDateOnly(today) }, orderBy: { startAt: 'asc' }, select: { outletId: true, startAt: true, endAt: true } }),
      this.religious(today, today),
    ]);
    const [row] = rows;
    return {
      applies: true, startDate, minVisitMins, mrisError,
      workday: isOfficeDay(today, religious),
      score: row.score, grade: row.grade, parts: row.parts,
      outlets: me.officeKpiOutlets.filter((o) => !o.toDate).map((o) => ({
        id: o.outletId, name: o.outlet.name,
        visits: visits.filter((v) => v.outletId === o.outletId).map((v) => ({ startAt: v.startAt, endAt: v.endAt, minutes: minutesOf(v) })),
      })),
      waiting: row.outlets.flatMap((o) => o.days.filter((d) => d.date < today && d.report.state === 'pending').map((d) => ({ outlet: o.name, date: d.date, deadline: d.report.deadline }))),
    };
  }

  private async religious(from: string, to: string) {
    const rows = await this.prisma.publicHoliday.findMany({ where: { religious: true, date: { gte: toDateOnly(from), lte: toDateOnly(to) } }, select: { date: true } });
    return new Set(rows.map((r) => ymd(r.date)));
  }

  private async compute(staff: Staff[], year: number, month: number) {
    const settings = await this.settings();
    const today = businessDateString();
    const base = { startDate: settings.startDate, minVisitMins: settings.minVisitMins };
    if (!staff.length) return { ...base, mrisError: null, rows: [] };
    const spans = staff.map((e) => {
      const period = payrollPeriod(year, month, e.outlet.payrollCutoffDay);
      const assigned = earliest(...e.officeKpiOutlets.map((o) => ymd(o.fromDate)));
      return { e, period, from: latest(period.start, settings.startDate, assigned, businessDateString(e.joinDate)), to: earliest(period.end, today) };
    });
    const from = earliest(...spans.map((s) => s.from));
    const to = latest(...spans.map((s) => s.to));
    const ids = staff.map((e) => e.id);
    const range = { gte: toDateOnly(from), lte: toDateOnly(to) };
    const started = from <= to;
    const [religious, away, visits, attendance, manual, loans, mris] = await Promise.all([
      // Batas laporan bisa jatuh beberapa hari sesudah periode
      this.religious(from, addDays(latest(from, to), 21)),
      started ? awayDays(this.prisma, ids, from, addDays(to, 21)) : new Set<string>(),
      this.prisma.officeVisit.findMany({ where: { employeeId: { in: ids }, date: range }, orderBy: { startAt: 'asc' } }),
      this.prisma.attendance.findMany({ where: { employeeId: { in: ids }, date: range, clockInTime: { not: null } }, select: { employeeId: true, date: true, clockOutTime: true, lateMinutes: true } }),
      attendanceAutoStart(this.prisma).then((auto) => this.prisma.manualAttendanceDay.findMany({ where: { employeeId: { in: ids }, date: range, ...activeManualDays(auto) }, select: { employeeId: true, date: true, kind: true, reason: true } })),
      this.prisma.kasbonLoan.findMany({ where: { employeeId: { in: ids }, disbursedAt: { gte: businessDayRange(from).start, lt: businessDayRange(latest(from, to)).end } }, select: { employeeId: true, disbursedAt: true } }),
      started ? this.reports(from, to) : { error: null, days: null, known: new Set<string>() },
    ]);

    const rows = await Promise.all(spans.map(async ({ e, period, from, to }) => {
      const mine = <T extends { employeeId: string }>(list: T[]) => list.filter((x) => x.employeeId === e.id);
      const isAway = (d: string) => away.has(`${e.id}|${d}`);
      const [myVisits, myAttendance, myManual] = [mine(visits), mine(attendance), mine(manual)];

      const outlets = e.officeKpiOutlets.filter((o) => ymd(o.fromDate) <= to && (!o.toDate || ymd(o.toDate) >= from)).map((o) => {
        const days: OutletDay[] = [];
        for (let d = latest(from, ymd(o.fromDate)); d <= earliest(to, o.toDate ? ymd(o.toDate) : to); d = addDays(d, 1)) {
          days.push(outletDay({
            date: d, today, religious, away: isAway, minMinutes: settings.minVisitMins,
            visits: myVisits.filter((v) => v.outletId === o.outletId && ymd(v.date) === d),
            mris: mris.days?.get(`${o.outletId}|${d}`),
          }));
        }
        return { id: o.outletId, name: o.outlet.name, inMris: mris.known.has(o.outletId), days };
      });

      const present: OfficeDay[] = [];
      const clock: DayState[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const row = myAttendance.find((a) => ymd(a.date) === d);
        const fix = myManual.find((m) => ymd(m.date) === d);
        // Diisi HR karena lupa absen = tidak lengkap; alasan lain bukan salah orangnya
        if (fix) { if (fix.reason === ManualDayReason.TELAT_ABSEN) clock.push('none'); }
        else if (row && (row.clockOutTime || d < today)) clock.push(row.clockOutTime ? 'ok' : 'none');
        if (!isOfficeDay(d, religious) || isAway(d) || fix?.kind === ManualDayKind.OFF) continue;
        if (fix) present.push(fix.kind === ManualDayKind.HADIR ? 'PRESENT' : fix.kind === ManualDayKind.TELAT ? 'LATE' : 'ABSENT');
        else if (row) present.push(row.lateMinutes > 0 ? 'LATE' : 'PRESENT');
        else if (d < today) present.push('ABSENT');
      }

      const days = outlets.flatMap((o) => o.days);
      const unknown = outlets.filter((o) => !o.inMris).map((o) => o.name);
      const mrisEmpty = mris.error ?? (unknown.length ? `${unknown.join(', ')} tidak ditemukan di MRIS` : 'Belum ada laporan yang jatuh tempo');
      const late = days.filter((d) => d.report.state === 'late').length;
      const debts = mine(loans).filter((l) => businessDateString(l.disbursedAt!) >= from).length;
      const worship = from <= to ? (await this.worship.resultsFor(e.outlet, [{ id: e.id, religion: e.religion, joinDate: businessDateTime(from, '12:00') }], period)).get(e.id) : undefined;
      const noWorship: CrewPart = { value: null, detail: from > to ? 'Belum dimulai' : e.religion && e.religion !== MUSLIM ? 'Tidak dihitung' : 'Agama belum diisi di Data Karyawan' };
      const parts: Record<OfficeKpiKey, CrewPart> = {
        visits: doneShare(days.map((d) => d.visit.state), (n, m) => `${n} dari ${m} kunjungan sah, masing-masing minimal ${settings.minVisitMins} menit`, 'Belum ada kunjungan yang wajib'),
        reports: doneShare(days.map((d) => d.report.state), (n, m) => `${n} dari ${m} laporan masuk paling lambat hari kerja berikutnya${late ? `, ${late} terlambat` : ''}`, mrisEmpty),
        opname: doneShare(days.map((d) => d.opname.state), (n, m) => `${n} dari ${m} hari berjualan sudah diopname`, mrisEmpty),
        attendance: attendancePart(present),
        clock: doneShare(clock, (n, m) => `${n} dari ${m} hari lengkap absen masuk dan pulang`, 'Belum ada absen'),
        kasbon: from > to ? { value: null, detail: 'Belum dimulai' } : debts ? { value: 0, detail: `${debts} kasbon dicairkan di periode ini` } : { value: 100, detail: 'Tidak ada kasbon baru di periode ini' },
        quran: worship ? { value: worship.quran.value, detail: `${worship.quran.done} dari ${worship.quran.target} juz yang seharusnya sudah selesai` } : noWorship,
        prayer: worship ? { value: worship.prayer.value, detail: worship.prayer.due ? `${worship.prayer.recorded} dari ${worship.prayer.due} waktu shalat di jam kerja` : 'Belum ada waktu shalat di jam kerja' } : noWorship,
      };
      const { score, filled } = weightedScore(OFFICE_KPI_KEYS, parts, settings.weights);
      return {
        employee: { id: e.id, fullName: e.fullName, position: e.position.title },
        period, score, filled,
        grade: filled >= CREW_MIN_FILLED ? kpiGrade(score) : null,
        parts: OFFICE_KPI_KEYS.map((key) => ({ key, weight: settings.weights[key], ...parts[key] })),
        outlets,
        manualVisits: myVisits.filter((v) => v.enteredByName).map((v) => ({ id: v.id, outletId: v.outletId, date: ymd(v.date), startAt: v.startAt, endAt: v.endAt, enteredByName: v.enteredByName, note: v.note })),
      };
    }));
    return { ...base, mrisError: mris.error, rows };
  }

  /** Laporan MRIS per "cabang|tanggal". MRIS mati tidak menghalangi nilai lain tampil. */
  private async reports(from: string, to: string) {
    // Semua resto ikut dicocokkan supaya nama yang mirip tidak salah pasang
    const outlets = await this.prisma.outlet.findMany({ where: { kind: OutletKind.RESTO }, select: { id: true, name: true } });
    let data: MrisReports;
    try {
      data = await this.mris.reports(from, to);
    } catch (e) {
      return { error: e instanceof HttpException ? e.message : 'MRIS sedang tidak bisa dibaca', days: null, known: new Set<string>() };
    }
    const shops = new Map(matchShops(data.outlets, outlets).map((s) => [s.mris, s.outletId]));
    const days = new Map<string, MrisReports['days'][number]>();
    for (const d of data.days) if (shops.get(d.outlet)) days.set(`${shops.get(d.outlet)}|${d.date}`, d);
    return { error: null, days, known: new Set([...shops.values()].filter((id): id is string => !!id)) };
  }
}

type Staff = {
  id: string; fullName: string; religion: string | null; joinDate: Date;
  position: { title: string };
  outlet: { id: string; payrollCutoffDay: number; prayerCityId: string | null; latitude: number; longitude: number };
  officeKpiOutlets: { outletId: string; fromDate: Date; toDate: Date | null; outlet: { id: string; name: string } }[];
};
