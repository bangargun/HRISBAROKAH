import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { KpiIndicator, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PayrollService } from '../payroll/payroll.service';
import { AuthUser, assertOutletAccess, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { AutoKey, OUTLET_SCORECARD, REPLACED_BY_TASKS, SCORECARDS, Scorecard, defaultIndicators, headTasksIndicator } from './kpi.defaults';
import { KpiDirection, MIN_FILLED, indicatorScore, sheetScore, targetSoFar, weightsComplete } from './kpi.score';
import { KpiSources } from './kpi-sources';
import { headsOf } from '../../common/utils/outlet-head.util';
import { businessDateString } from '../../common/utils/business-date.util';
import { TasksService } from '../tasks/tasks.service';
import { MrisClient } from '../outlet-sales/mris.client';
import { KpiSheetActionDto, KpiSheetQueryDto, SaveOmzetTargetsDto, SaveKpiEntriesDto, SaveKpiIndicatorsDto } from './kpi.dto';

const ADMIN = new Set<UserRole>([UserRole.SUPER_ADMIN, UserRole.HR_ADMIN]);
const FILLERS = new Set<UserRole>([UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN]);
const num = (d: Prisma.Decimal | null | undefined) => (d === null || d === undefined ? null : Number(d));
const HEAD_TASKS_ID = '7d1f0a52-3c64-4b8e-9a57-20a5b0c6e201';
/** Indikator yang berlaku pada bulan itu. */
const validIn = (year: number, month: number): Prisma.KpiIndicatorWhereInput => {
  const ym = year * 100 + month;
  return { AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: ym } }] }, { OR: [{ validUntil: null }, { validUntil: { gte: ym } }] }] };
};
const actorName = (u: AuthUser & { profile?: { fullName?: string } | null }) => u.profile?.fullName || u.username;

export type KpiRow = {
  indicatorId: string; code: string | null; area: string; name: string; definition: string; pic: string; unit: string;
  direction: string; weight: number; source: string; autoKey: string | null; tolerance: number | null;
  target: number | null; actual: number | null; score: number | null; weighted: number | null;
  /** Target sampai hari terakhir yang selesai, bila bulannya masih berjalan (dasar nilai omzet) */
  targetNow?: number | null;
  /** Sebab capaian otomatis kosong */
  note?: string | null;
};
export type KpiSheetView = {
  scorecard: string; scopeId: string; scopeName: string; year: number; month: number;
  status: 'DRAFT' | 'LOCKED' | 'FINAL'; lockedByName: string | null; lockedAt: Date | null; validatedByName: string | null; validatedAt: Date | null;
  manager: string | null; rows: KpiRow[]; score: number | null; grade: string | null; filledWeight: number; missing: number;
  can: { fill: boolean; lock: boolean; validate: boolean; unlock: boolean };
  /** Catatan pribadi Kepala Cabang; bahan pembinaan, tidak masuk nilai */
  personal?: Awaited<ReturnType<PayrollService['headNotes']>>;
};

export const SCORECARD_LABEL: Record<Scorecard, string> = {
  CORPORATE: 'Perusahaan', HR: 'HR', FINANCE: 'Finance', OPERATIONS: 'Operasional', PURCHASING: 'Purchasing', MARKETING: 'Marketing', OUTLET_HEAD: 'Kepala Cabang',
};

/** Omzet yang tersimpan sebagai "manual, nanti dari MRIS" kini otomatis; pilihan Manual yang disengaja tetap dihormati. */
const withOmzet = <T extends { scorecard: string; code: string | null; source: string; autoKey: string | null }>(i: T): T =>
  i.scorecard === OUTLET_SCORECARD && i.code === 'OMZET' && i.source === 'MRIS' ? { ...i, source: 'AUTO', autoKey: 'OMZET' } : i;

@Injectable()
export class KpiService {
  constructor(private prisma: PrismaService, private payroll: PayrollService, private mris: MrisClient, private tasks: TasksService) {}

  private sources(year: number, month: number) { return new KpiSources(this.prisma, this.payroll, this.mris, this.tasks, year, month); }

  /** Isi indikator dari dokumen KPI 2027 sekali saja, saat tabel masih kosong. */
  private async ensureDefaults() {
    if (await this.prisma.kpiIndicator.count()) return this.addHeadTasks();
    await this.prisma.kpiIndicator.createMany({ data: defaultIndicators() });
  }

  /**
   * Sekali saja: "Tugas dari SPV" (20%) menggantikan empat indikator 5% mulai bulan depan, sehingga scorecard
   * bulan berjalan dan sebelumnya tetap memakai susunan lama. Bobot yang sudah diubah HR tidak disentuh.
   */
  private async addHeadTasks() {
    if (await this.prisma.kpiIndicator.count({ where: { scorecard: OUTLET_SCORECARD, OR: [{ autoKey: 'HEAD_TASKS' }, { id: HEAD_TASKS_ID }] } })) return;
    const old = await this.prisma.kpiIndicator.findMany({ where: { scorecard: OUTLET_SCORECARD, active: true, weight: 5, name: { in: REPLACED_BY_TASKS } }, select: { id: true } });
    if (old.length !== REPLACED_BY_TASKS.length) return;
    const [y, m] = businessDateString().split('-').map(Number);
    await this.prisma.$transaction([
      this.prisma.kpiIndicator.createMany({ data: [{ ...headTasksIndicator(), id: HEAD_TASKS_ID, validFrom: m === 12 ? (y + 1) * 100 + 1 : y * 100 + m + 1 }], skipDuplicates: true }),
      this.prisma.kpiIndicator.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { validUntil: y * 100 + m } }),
    ]);
  }

  // ---------- Hak akses ----------
  private isOutlet(scorecard: string) { return scorecard === OUTLET_SCORECARD; }

  /** Cakupan yang sah: cabang untuk Kepala Cabang (dicek izin cabang), atau kode scorecard sendiri. */
  private async resolveScope(user: AuthUser, scorecard: string, scopeId?: string) {
    if (!this.isOutlet(scorecard)) {
      if (user.role === UserRole.STORE_MANAGER) throw new ForbiddenException('Kepala cabang hanya bisa melihat scorecard cabangnya');
      return { scopeId: scorecard, scopeName: SCORECARD_LABEL[scorecard as Scorecard], manager: null as string | null };
    }
    if (!scopeId) throw new BadRequestException('Pilih cabang');
    assertOutletAccess(user, scopeId, 'Anda tidak punya izin untuk cabang ini');
    const outlet = await this.prisma.outlet.findUnique({ where: { id: scopeId }, select: { name: true } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    return { scopeId, scopeName: outlet.name, manager: await this.headNames(scopeId) };
  }

  private async headNames(outletId: string) {
    return (await headsOf(this.prisma, [outletId])).get(outletId)?.map((h) => h.fullName).join(', ') || null;
  }

  private can(user: AuthUser, scorecard: string, status: string) {
    const outlet = this.isOutlet(scorecard);
    const admin = ADMIN.has(user.role);
    return {
      fill: status === 'DRAFT' && (FILLERS.has(user.role) || (outlet && user.role === UserRole.AREA_MANAGER)),
      lock: status === 'DRAFT' && (admin || (outlet && user.role === UserRole.AREA_MANAGER)),
      validate: status === 'LOCKED' && admin,
      unlock: status !== 'DRAFT' && admin,
    };
  }

  // ---------- Indikator & bobot ----------
  async indicators(scorecard?: string) {
    await this.ensureDefaults();
    const rows = await this.prisma.kpiIndicator.findMany({
      // Indikator yang sudah diganti tidak diatur lagi; hanya dipakai scorecard bulan lama
      where: { active: true, validUntil: null, ...(scorecard && { scorecard }) },
      orderBy: [{ scorecard: 'asc' }, { sortOrder: 'asc' }],
    });
    return {
      scorecards: SCORECARDS.map((s) => ({ id: s, label: SCORECARD_LABEL[s], totalWeight: Math.round(rows.filter((r) => r.scorecard === s).reduce((n, r) => n + r.weight, 0) * 10) / 10 })),
      indicators: rows.map(withOmzet).map((r) => ({ ...r, defaultTarget: num(r.defaultTarget), tolerance: num(r.tolerance) })),
    };
  }

  /** Simpan seluruh daftar satu scorecard: yang tidak dikirim dinonaktifkan; total bobot aktif harus 100. */
  async saveIndicators(user: AuthUser, dto: SaveKpiIndicatorsDto) {
    if (!ADMIN.has(user.role)) throw new ForbiddenException('Hanya Super Admin dan HR yang bisa mengubah indikator dan bobot');
    await this.ensureDefaults();
    const list = dto.indicators.filter((i) => i.active !== false);
    if (!list.length) throw new BadRequestException('Scorecard harus punya minimal satu indikator');
    if (!weightsComplete(list.map((i) => i.weight))) {
      const total = Math.round(list.reduce((n, i) => n + i.weight, 0) * 10) / 10;
      throw new BadRequestException(`Total bobot harus 100% (sekarang ${total}%)`);
    }
    for (const i of list) {
      if (i.source === 'AUTO' && !i.autoKey) throw new BadRequestException(`Indikator "${i.name}" otomatis tapi sumber datanya belum dipilih`);
    }
    const existing = await this.prisma.kpiIndicator.findMany({ where: { scorecard: dto.scorecard, validUntil: null }, select: { id: true } });
    const known = new Set(existing.map((e) => e.id));
    await this.prisma.$transaction(async (tx) => {
      const keep: string[] = [];
      for (const [i, d] of list.entries()) {
        const data = {
          scorecard: dto.scorecard, code: d.code || null, area: d.area.trim(), name: d.name.trim(), definition: d.definition?.trim() ?? '', pic: d.pic?.trim() ?? '',
          unit: d.unit, direction: d.direction, weight: d.weight, source: d.source, autoKey: d.source === 'AUTO' ? d.autoKey ?? null : null,
          defaultTarget: d.defaultTarget ?? null, tolerance: d.tolerance ?? null, sortOrder: i, active: true,
        };
        if (d.id && known.has(d.id)) {
          await tx.kpiIndicator.update({ where: { id: d.id }, data });
          keep.push(d.id);
        } else keep.push((await tx.kpiIndicator.create({ data })).id);
      }
      await tx.kpiIndicator.updateMany({ where: { scorecard: dto.scorecard, validUntil: null, id: { notIn: keep } }, data: { active: false } });
    });
    return this.indicators(dto.scorecard);
  }

  // ---------- Scorecard bulanan ----------
  private async rowsFor(indicators: KpiIndicator[], scopeId: string, outletScope: string | null, year: number, month: number, src: KpiSources) {
    const entries = await this.prisma.kpiEntry.findMany({ where: { indicatorId: { in: indicators.map((i) => i.id) }, scopeId, year, month } });
    const byId = new Map(entries.map((e) => [e.indicatorId, e]));
    const rows: KpiRow[] = [];
    for (const ind of indicators) {
      const e = byId.get(ind.id);
      const key = ind.source === 'AUTO' ? (ind.autoKey as AutoKey | null) : null;
      let target = e?.target != null ? num(e.target) : num(ind.defaultTarget);
      const actual = key ? await src.value(key, outletScope) : num(e?.actual);
      const tolerance = num(ind.tolerance);
      let targetNow: number | null = null;
      if (key === 'OMZET' && target !== null) {
        const { days, daysInMonth } = await src.omzet(outletScope);
        // Target 0 akan bernilai 100, jadi dianggap belum diisi
        if (target <= 0) target = null;
        else if (days < daysInMonth) targetNow = targetSoFar(target, days, daysInMonth);
      }
      const score = indicatorScore(ind.direction as KpiDirection, targetNow ?? target, actual, tolerance);
      rows.push({
        indicatorId: ind.id, code: ind.code, area: ind.area, name: ind.name, definition: ind.definition, pic: ind.pic, unit: ind.unit,
        direction: ind.direction, weight: ind.weight, source: ind.source, autoKey: ind.autoKey, tolerance,
        target, actual, score, weighted: score === null ? null : Math.round(score * ind.weight) / 100,
        targetNow, note: key && actual === null ? await src.note(key, outletScope) : null,
      });
    }
    return rows;
  }

  private async build(user: AuthUser, scorecard: string, scope: { scopeId: string; scopeName: string; manager: string | null }, year: number, month: number, src: KpiSources): Promise<KpiSheetView> {
    const sheet = await this.prisma.kpiSheet.findUnique({ where: { scorecard_scopeId_year_month: { scorecard, scopeId: scope.scopeId, year, month } } });
    const status = (sheet?.status ?? 'DRAFT') as KpiSheetView['status'];
    const base = {
      scorecard, ...scope, year, month, status,
      lockedByName: sheet?.lockedByName ?? null, lockedAt: sheet?.lockedAt ?? null, validatedByName: sheet?.validatedByName ?? null, validatedAt: sheet?.validatedAt ?? null,
      can: this.can(user, scorecard, status),
    };
    // Final: pakai salinan saat divalidasi agar perubahan bobot/data sesudahnya tidak mengubah nilai
    if (status === 'FINAL' && sheet?.snapshot) {
      const rows = sheet.snapshot as unknown as KpiRow[];
      return { ...base, rows, score: sheet.score, grade: sheet.grade, filledWeight: sheetScore(rows).filledWeight, missing: rows.filter((r) => r.score === null).length };
    }
    const indicators = (await this.prisma.kpiIndicator.findMany({ where: { scorecard, active: true, ...validIn(year, month) }, orderBy: { sortOrder: 'asc' } })).map(withOmzet);
    const rows = await this.rowsFor(indicators, scope.scopeId, this.isOutlet(scorecard) ? scope.scopeId : null, year, month, src);
    const s = sheetScore(rows);
    const grade = this.isOutlet(scorecard) && s.filledWeight < MIN_FILLED ? null : s.grade;
    return { ...base, rows, score: s.score, grade, filledWeight: s.filledWeight, missing: rows.filter((r) => r.score === null).length };
  }

  async sheet(user: AuthUser, q: KpiSheetQueryDto) {
    await this.ensureDefaults();
    const scope = await this.resolveScope(user, q.scorecard, q.scopeId);
    const view = await this.build(user, q.scorecard, scope, q.year, q.month, this.sources(q.year, q.month));
    if (!this.isOutlet(q.scorecard)) return view;
    const notes = await this.payroll.headNotes(scope.scopeId, q.year, q.month);
    // Sesama Kepala Cabang tidak melihat catatan pribadi satu sama lain
    const own = user.role === UserRole.STORE_MANAGER ? (await headsOf(this.prisma, [scope.scopeId])).get(scope.scopeId)?.filter((h) => h.userId === user.id).map((h) => h.id) : null;
    return { ...view, personal: own ? notes.filter((n) => own.includes(n.employeeId)) : notes };
  }

  /** Target omzet sebulan untuk banyak cabang sekaligus; cabang yang scorecard-nya sudah dikunci ditolak. */
  async saveOmzetTargets(user: AuthUser, dto: SaveOmzetTargetsDto) {
    if (!this.can(user, OUTLET_SCORECARD, 'DRAFT').fill) throw new ForbiddenException('Anda tidak bisa mengatur target omzet');
    await this.ensureDefaults();
    const ids = dto.targets.map((t) => t.outletId);
    for (const id of ids) assertOutletAccess(user, id, 'Anda tidak punya izin untuk cabang ini');
    const [indicator, known, locked] = await Promise.all([
      this.prisma.kpiIndicator.findFirst({ where: { scorecard: OUTLET_SCORECARD, code: 'OMZET', active: true } }),
      this.prisma.outlet.count({ where: { id: { in: ids }, kind: 'RESTO' } }),
      this.prisma.kpiSheet.count({ where: { scorecard: OUTLET_SCORECARD, scopeId: { in: ids }, year: dto.year, month: dto.month, status: { not: 'DRAFT' } } }),
    ]);
    if (!indicator) throw new BadRequestException('Indikator "Pencapaian omzet" tidak aktif di Indikator & Bobot');
    if (known !== new Set(ids).size) throw new BadRequestException('Ada cabang yang tidak dikenal');
    if (locked) throw new ConflictException('Ada scorecard yang sudah dikunci; buka kunci dulu untuk mengubah targetnya');
    const by = actorName(user);
    await this.prisma.$transaction(
      dto.targets.map(({ outletId, target }) => {
        const key = { indicatorId: indicator.id, scopeId: outletId, year: dto.year, month: dto.month };
        const data = { target: target ?? null, updatedByName: by };
        return this.prisma.kpiEntry.upsert({ where: { indicatorId_scopeId_year_month: key }, create: { ...key, ...data }, update: data });
      }),
    );
    return { saved: dto.targets.length };
  }

  async saveEntries(user: AuthUser, dto: SaveKpiEntriesDto) {
    const scope = await this.resolveScope(user, dto.scorecard, dto.scopeId);
    const current = await this.prisma.kpiSheet.findUnique({ where: { scorecard_scopeId_year_month: { scorecard: dto.scorecard, scopeId: scope.scopeId, year: dto.year, month: dto.month } } });
    const status = current?.status ?? 'DRAFT';
    if (!this.can(user, dto.scorecard, 'DRAFT').fill) throw new ForbiddenException('Anda tidak bisa mengisi scorecard ini');
    if (status !== 'DRAFT') throw new ConflictException('Scorecard sudah dikunci; buka kunci dulu untuk mengubah');
    const indicators = (await this.prisma.kpiIndicator.findMany({ where: { scorecard: dto.scorecard, active: true, id: { in: dto.entries.map((e) => e.indicatorId) } } })).map(withOmzet);
    const byId = new Map(indicators.map((i) => [i.id, i]));
    const by = actorName(user);
    await this.prisma.$transaction(
      dto.entries.filter((e) => byId.has(e.indicatorId)).map((e) => {
        // Capaian indikator otomatis selalu dihitung ulang dari data HRIS; hanya targetnya yang disimpan
        const data = { target: e.target ?? null, ...(byId.get(e.indicatorId)!.source !== 'AUTO' && { actual: e.actual ?? null }), updatedByName: by };
        return this.prisma.kpiEntry.upsert({
          where: { indicatorId_scopeId_year_month: { indicatorId: e.indicatorId, scopeId: scope.scopeId, year: dto.year, month: dto.month } },
          create: { indicatorId: e.indicatorId, scopeId: scope.scopeId, year: dto.year, month: dto.month, ...data },
          update: data,
        });
      }),
    );
    return this.sheet(user, dto);
  }

  async act(user: AuthUser, dto: KpiSheetActionDto) {
    const view = await this.sheet(user, dto);
    if (!view.can[dto.action]) {
      throw new ForbiddenException(
        dto.action === 'lock' ? 'Scorecard ini tidak bisa Anda kunci' : dto.action === 'validate' ? 'Validasi hanya oleh HR / Super Admin, setelah dikunci atasan' : 'Buka kunci hanya oleh HR / Super Admin',
      );
    }
    let headIds: string[] = [];
    if (dto.action === 'validate' && this.isOutlet(dto.scorecard)) {
      const omzet = view.rows.find((r) => r.autoKey === 'OMZET');
      if (omzet) {
        // Nilai final menentukan insentif, jadi omzetnya harus terbaca dan bulannya sudah selesai
        const { note, days, daysInMonth } = await this.sources(dto.year, dto.month).omzet(view.scopeId);
        if (note || omzet.actual === null) throw new ConflictException(`Omzet belum terbaca, jadi belum bisa difinalkan. ${note ?? 'Coba lagi sebentar lagi'}.`);
        if (days < daysInMonth) throw new ConflictException('Bulan ini belum selesai. Scorecard bisa difinalkan setelah hari penjualan terakhirnya tutup.');
      }
      headIds = (await headsOf(this.prisma, [view.scopeId])).get(view.scopeId)?.map((h) => h.id) ?? [];
    }
    const key = { scorecard: dto.scorecard, scopeId: view.scopeId, year: dto.year, month: dto.month };
    const by = actorName(user);
    const now = new Date();
    const data =
      dto.action === 'lock' ? { status: 'LOCKED', lockedByName: by, lockedAt: now }
      : dto.action === 'validate' ? { status: 'FINAL', validatedByName: by, validatedAt: now, score: view.score, grade: view.grade, snapshot: view.rows as unknown as Prisma.InputJsonValue, headIds }
      : { status: 'DRAFT', lockedByName: null, lockedAt: null, validatedByName: null, validatedAt: null, score: null, grade: null, snapshot: Prisma.DbNull, headIds: [] };
    await this.prisma.kpiSheet.upsert({ where: { scorecard_scopeId_year_month: key }, create: { ...key, ...data }, update: data });
    return this.sheet(user, dto);
  }

  // ---------- Ringkasan ----------
  async summary(user: AuthUser, year: number, month: number) {
    if (user.role === UserRole.STORE_MANAGER) throw new ForbiddenException('Ringkasan KPI untuk manajemen');
    await this.ensureDefaults();
    const src = this.sources(year, month);
    const filter = scopedOutletId(user);
    const outlets = await this.prisma.outlet.findMany({
      where: { kind: 'RESTO', isActive: true, ...(filter && { id: filter }) },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    const heads = await headsOf(this.prisma, outlets.map((o) => o.id));
    const orgCards = SCORECARDS.filter((s) => s !== OUTLET_SCORECARD);
    const org: KpiSheetView[] = [];
    for (const s of orgCards) org.push(await this.build(user, s, { scopeId: s, scopeName: SCORECARD_LABEL[s], manager: null }, year, month, src));
    const outletSheets: KpiSheetView[] = [];
    for (const o of outlets) outletSheets.push(await this.build(user, OUTLET_SCORECARD, { scopeId: o.id, scopeName: o.name, manager: heads.get(o.id)?.map((h) => h.fullName).join(', ') || null }, year, month, src));

    const compact = (v: KpiSheetView) => ({ scorecard: v.scorecard, scopeId: v.scopeId, name: v.scopeName, manager: v.manager, score: v.score, grade: v.grade, status: v.status, missing: v.missing, filledWeight: v.filledWeight });
    const outletCard = (v: KpiSheetView) => {
      const omzet = v.rows.find((r) => r.code === 'OMZET');
      return {
        ...compact(v),
        areas: [...new Set(v.rows.map((r) => r.area))].map((area) => {
          const rows = v.rows.filter((r) => r.area === area);
          return { area, weight: Math.round(rows.reduce((n, r) => n + r.weight, 0) * 10) / 10, score: sheetScore(rows).score };
        }),
        omzet: omzet ? { target: omzet.target, targetNow: omzet.targetNow ?? null, actual: omzet.actual, note: omzet.note ?? null } : null,
      };
    };
    const corporate = org[0];
    const trendRows = await this.prisma.kpiSheet.findMany({ where: { scorecard: 'CORPORATE', scopeId: 'CORPORATE', year, status: 'FINAL' }, select: { month: true, score: true } });
    const trend = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      if (m === month) return { month: m, score: corporate.score, final: corporate.status === 'FINAL' };
      const t = trendRows.find((r) => r.month === m);
      return { month: m, score: t?.score ?? null, final: !!t };
    });
    const prev = await this.prisma.kpiSheet.findUnique({
      where: { scorecard_scopeId_year_month: { scorecard: 'CORPORATE', scopeId: 'CORPORATE', year: month === 1 ? year - 1 : year, month: month === 1 ? 12 : month - 1 } },
      select: { score: true, status: true },
    });
    const all = [...org, ...outletSheets];
    const red = all
      .flatMap((v) => v.rows.filter((r) => r.score !== null && r.score < 90).map((r) => ({ scorecard: v.scorecard, scopeId: v.scopeId, scopeName: v.scopeName, name: r.name, unit: r.unit, target: r.targetNow ?? r.target, actual: r.actual, score: r.score! })))
      .sort((a, b) => a.score - b.score)
      .slice(0, 6);
    const outletScores = outletSheets.filter((v) => v.grade !== null).map((v) => v.score!);
    return {
      year, month,
      corporate: { ...compact(corporate), previous: prev?.status === 'FINAL' ? prev.score : null },
      departments: org.slice(1).map(compact),
      // Yang datanya belum cukup (tanpa nilai huruf) selalu di bawah yang sudah bisa diperingkat
      outlets: outletSheets.map(outletCard).sort((a, b) => Number(!!b.grade) - Number(!!a.grade) || (b.score ?? -1) - (a.score ?? -1)),
      outletAverage: outletScores.length ? Math.round((outletScores.reduce((s, v) => s + v, 0) / outletScores.length) * 10) / 10 : null,
      trend,
      red,
      progress: {
        final: all.filter((v) => v.status === 'FINAL').length,
        locked: all.filter((v) => v.status === 'LOCKED').length,
        total: all.length,
        missing: all.filter((v) => v.status !== 'FINAL').reduce((n, v) => n + v.missing, 0),
      },
    };
  }
}
