import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, Prisma, PayrollStatus, RequestStatus, RequestType, ExitStatus, ExitType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { PayrollRules, calculatePayroll, completedMonths, payrollPeriod } from './payroll.calculator';
import { PayrollPeriodDto, UpdatePayrollSettingsDto } from './payroll.dto';

const SETTINGS_ID = 'default';
const LEAVE_TYPES: RequestType[] = [
  RequestType.CUTI_TAHUNAN,
  RequestType.CUTI_KHUSUS,
  RequestType.IZIN,
  RequestType.SAKIT,
];
const ymd = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class PayrollService {
  constructor(private prisma: PrismaService) {}

  /** Pengaturan Standar: dipakai cabang yang belum punya pengaturan sendiri. */
  async getSettings() {
    return this.toRules(await this.settingsRow());
  }

  /** Angka gaji yang berlaku di satu cabang: milik cabang itu, atau Standar. */
  async rulesFor(outletId: string) {
    const row = await this.prisma.outletPayrollSetting.findUnique({ where: { outletId } });
    return row ? this.toRules(row) : this.getSettings();
  }

  /** Semua cabang aktif dengan angka yang berlaku (untuk tabel perbandingan). */
  async outletSettingsOverview() {
    const [standard, outlets] = await Promise.all([
      this.getSettings(),
      this.prisma.outlet.findMany({
        where: { isActive: true },
        select: { id: true, name: true, payrollSetting: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      standard,
      outlets: outlets.map((o) => ({
        outletId: o.id,
        outletName: o.name,
        custom: !!o.payrollSetting,
        settings: o.payrollSetting ? this.toRules(o.payrollSetting) : standard,
      })),
    };
  }

  async outletSettings(outletId: string) {
    const outlet = await this.outletOrThrow(outletId);
    const row = await this.prisma.outletPayrollSetting.findUnique({ where: { outletId } });
    return { outletId, outletName: outlet.name, custom: !!row, settings: row ? this.toRules(row) : await this.getSettings() };
  }

  /** Simpan angka khusus cabang. Pertama kali: angka Standar disalin lalu ditimpa isian. */
  async updateOutletSettings(actorId: string, outletId: string, dto: UpdatePayrollSettingsDto) {
    await this.outletOrThrow(outletId);
    const { updatedAt, ...standard } = await this.getSettings();
    await this.prisma.outletPayrollSetting.upsert({
      where: { outletId },
      create: { outletId, ...standard, ...dto, updatedById: actorId },
      update: { ...dto, updatedById: actorId },
    });
    return this.outletSettings(outletId);
  }

  /** Hapus pengaturan khusus: cabang kembali memakai Standar. */
  async resetOutletSettings(outletId: string) {
    await this.outletOrThrow(outletId);
    await this.prisma.outletPayrollSetting.deleteMany({ where: { outletId } });
    return this.outletSettings(outletId);
  }

  /**
   * Batas kasbon karyawan: persen "Batas kasbon" dari gaji pokok penuh sesuai masa kerja hari ini
   * (gaji pokok masa percobaan atau tetap, sama dengan rumus gaji), memakai angka cabang asalnya.
   */
  async kasbonLimit(joinDate: Date, outletId: string) {
    const rules = await this.rulesFor(outletId);
    const months = completedMonths(ymd(joinDate), businessDateString());
    const basicSalary = months < rules.probationMonths ? rules.basicSalaryProbation : rules.basicSalaryRegular;
    return { basicSalary, percent: rules.kasbonMaxPercent, maxAmount: Math.floor((basicSalary * rules.kasbonMaxPercent) / 100) };
  }

  async updateSettings(actorId: string, dto: UpdatePayrollSettingsDto) {
    await this.settingsRow();
    const row = await this.prisma.payrollSetting.update({
      where: { id: SETTINGS_ID },
      data: { ...dto, updatedById: actorId },
    });
    return this.toRules(row);
  }

  async list(dto: PayrollPeriodDto) {
    const outlet = await this.outletOrThrow(dto.outletId);
    const rows = await this.prisma.payroll.findMany({
      where: { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month },
      include: { employee: { select: { id: true, nik: true, fullName: true, position: { select: { title: true } } } } },
      orderBy: { employee: { fullName: 'asc' } },
    });
    // Gaji yang sudah dihitung memakai periode saat itu, walau tanggal tutup buku kemudian diubah
    const period = rows.length
      ? { start: ymd(rows[0].periodStart), end: ymd(rows[0].periodEnd) }
      : payrollPeriod(dto.year, dto.month, outlet.payrollCutoffDay);
    return { outlet: { id: outlet.id, name: outlet.name, payrollCutoffDay: outlet.payrollCutoffDay }, period, rows };
  }

  /** Slip gaji karyawan yang login: 12 periode terakhir yang sudah difinalkan (draf tidak ditampilkan). */
  async myPayslips(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const rows = await this.prisma.payroll.findMany({
      where: { employeeId: profile.id, status: PayrollStatus.FINALIZED },
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
      take: 12,
      include: { outlet: { select: { name: true } } },
    });
    return rows.map(({ kasbonAllocations, finalizedById, payslipPdfUrl, ...r }) => ({
      ...r,
      periodStart: ymd(r.periodStart),
      periodEnd: ymd(r.periodEnd),
    }));
  }

  /**
   * Perhitungan bulan berjalan untuk karyawan yang login (rumus sama dengan hitung gaji HR, data sampai
   * hari ini, tidak disimpan) beserta urutan KPI kru satu cabang. `result` null bila karyawan tidak
   * dihitung di cabang ini (mis. gajinya periode ini sudah difinalkan di cabang lain).
   */
  async myCurrent(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      select: { id: true, outlet: { select: { id: true, name: true, payrollCutoffDay: true } } },
    });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const today = businessDateString();
    let [year, month] = today.split('-').map(Number);
    if (today > payrollPeriod(year, month, profile.outlet.payrollCutoffDay).end) {
      [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
    }
    const { period, results } = await this.computePeriod(profile.outlet, year, month);
    const mine = results.find((r) => r.employee.id === profile.id)?.result ?? null;
    const sorted = [...results].sort(
      (a, b) => Number(b.result.kpi.complete) - Number(a.result.kpi.complete) || b.result.kpi.score - a.result.kpi.score,
    );
    let rank = 0;
    const ranking = sorted.map(({ employee, result }) => ({
      // Nomor peringkat hanya untuk KPI yang lengkap; yang belum lengkap di bawah tanpa nomor
      rank: result.kpi.complete ? ++rank : null,
      fullName: employee.fullName,
      score: result.kpi.score,
      grade: result.kpi.grade,
      isMe: employee.id === profile.id,
    }));
    let payslip = null;
    if (mine) {
      const { kasbonAllocations, kpi, kpiIncentive, ...amounts } = mine;
      payslip = { ...amounts, bonusIncentive: kpiIncentive };
    }
    return {
      outlet: profile.outlet.name,
      periodYear: year,
      periodMonth: month,
      period,
      asOf: today,
      payslip,
      kpi: mine ? { ...mine.kpi, incentive: mine.kpiIncentive } : null,
      ranking,
    };
  }

  /**
   * Hitung gaji (termasuk KPI) semua karyawan cabang untuk satu periode, tanpa menyimpan.
   * Dipakai oleh generate (draf gaji) dan layar KPI agar angkanya selalu sama.
   */
  private async computePeriod(outlet: { id: string; payrollCutoffDay: number }, year: number, month: number) {
    const period = payrollPeriod(year, month, outlet.payrollCutoffDay);
    const today = businessDateString();
    const start = toDateOnly(period.start);
    const end = toDateOnly(period.end);
    const exitInPeriod = { status: { not: ExitStatus.CANCELLED }, lastWorkingDate: { gte: start, lte: end } };
    const employees = await this.prisma.employeeProfile.findMany({
      // Karyawan aktif, plus yang hari terakhir kerjanya jatuh di periode ini (sudah atau belum ditutup HR)
      where: {
        outletId: outlet.id,
        joinDate: { lte: businessDateTime(period.end, '23:59') },
        OR: [{ user: { isActive: true } }, { exits: { some: { ...exitInPeriod } } }],
      },
      select: {
        id: true,
        fullName: true,
        joinDate: true,
        maritalStatus: true,
        exits: { where: exitInPeriod, orderBy: { lastWorkingDate: 'asc' }, take: 1, select: { type: true, lastWorkingDate: true } },
      },
    });
    const ids = employees.map((e) => e.id);

    // Karyawan yang gajinya bulan ini sudah difinalkan di cabang lain (pindah cabang) dilewati
    const finalizedElsewhere = new Set(
      (
        await this.prisma.payroll.findMany({
          where: { employeeId: { in: ids }, periodYear: year, periodMonth: month, NOT: { outletId: outlet.id } },
          select: { employeeId: true },
        })
      ).map((p) => p.employeeId),
    );

    const [rules, attendance, schedules, leaves, kasbons, surveys] = await Promise.all([
      this.rulesFor(outlet.id),
      this.prisma.attendance.findMany({
        where: { employeeId: { in: ids }, date: { gte: start, lte: end }, clockInTime: { not: null } },
        select: { employeeId: true, date: true, lateMinutes: true, status: true, breaks: { select: { isOverLimit: true } } },
      }),
      this.prisma.shiftSchedule.findMany({
        where: { employeeId: { in: ids }, date: { gte: start, lte: end } },
        select: { employeeId: true, date: true },
      }),
      this.prisma.employeeRequest.findMany({
        where: {
          employeeId: { in: ids },
          status: RequestStatus.APPROVED,
          type: { in: LEAVE_TYPES },
          startDate: { lte: businessDateTime(period.end, '23:59') },
          OR: [{ endDate: { gte: start } }, { endDate: null, startDate: { gte: start } }],
        },
        select: { employeeId: true, type: true, startDate: true, endDate: true },
      }),
      this.prisma.kasbonLoan.findMany({
        where: {
          employeeId: { in: ids },
          isFullyPaid: false,
          remainingAmount: { gt: 0 },
          disbursedAt: { not: null, lte: businessDateTime(period.end, '23:59') },
          request: { status: RequestStatus.DISBURSED },
        },
        orderBy: { disbursedAt: 'asc' },
        select: { id: true, employeeId: true, monthlyDeduction: true, remainingAmount: true },
      }),
      this.prisma.survey360Response.groupBy({
        by: ['targetId'],
        where: { targetId: { in: ids }, periodYear: year, periodMonth: month },
        _avg: { average: true },
      }),
    ]);

    const group = <T extends { employeeId: string }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const r of rows) map.set(r.employeeId, [...(map.get(r.employeeId) ?? []), r]);
      return map;
    };
    const attendanceBy = group(attendance);
    const schedulesBy = group(schedules);
    const leavesBy = group(leaves);
    const kasbonsBy = group(kasbons);

    const surveyOf = new Map(surveys.map((s) => [s.targetId, s._avg.average]));
    const results: { employee: (typeof employees)[number]; result: ReturnType<typeof calculatePayroll> }[] = [];
    for (const e of employees) {
      if (finalizedElsewhere.has(e.id)) continue;
      // Mengundurkan diri: gaji periode terakhir tidak dibayar (kesepakatan). PHK: prorata sampai hari terakhir.
      const exit = e.exits[0];
      if (exit?.type === ExitType.RESIGN) continue;
      const r = calculatePayroll(rules, {
        joinDate: ymd(e.joinDate),
        endDate: exit ? ymd(exit.lastWorkingDate) : null,
        maritalStatus: e.maritalStatus,
        period,
        today,
        attendance: (attendanceBy.get(e.id) ?? []).map((a) => ({
          date: ymd(a.date),
          lateMinutes: a.lateMinutes,
          late: a.status === AttendanceStatus.LATE,
        })),
        breakDays: (attendanceBy.get(e.id) ?? [])
          .filter((a) => a.breaks.length > 0)
          .map((a) => ({ date: ymd(a.date), overLimit: a.breaks.some((b) => b.isOverLimit) })),
        surveyAverage: surveyOf.get(e.id) ?? null,
        scheduledDates: (schedulesBy.get(e.id) ?? []).map((s) => ymd(s.date)),
        approvedLeaves: (leavesBy.get(e.id) ?? [])
          .filter((l) => l.startDate)
          .map((l) => ({
            type: l.type,
            start: businessDateString(l.startDate!),
            end: businessDateString(l.endDate ?? l.startDate!),
          })),
        kasbons: (kasbonsBy.get(e.id) ?? []).map((k) => ({
          id: k.id,
          monthlyDeduction: Number(k.monthlyDeduction),
          remainingAmount: Number(k.remainingAmount),
        })),
      });
      results.push({ employee: e, result: r });
    }
    return { period, start, end, today, employees, finalizedElsewhere, results };
  }

  async generate(dto: PayrollPeriodDto) {
    const outlet = await this.outletOrThrow(dto.outletId);
    const period = payrollPeriod(dto.year, dto.month, outlet.payrollCutoffDay);
    if (period.start > businessDateString()) {
      throw new BadRequestException(`Periode ${period.start} s.d. ${period.end} belum dimulai`);
    }

    const where = { outletId: outlet.id, periodYear: dto.year, periodMonth: dto.month };
    if (await this.prisma.payroll.count({ where: { ...where, status: PayrollStatus.FINALIZED } })) {
      throw new ConflictException('Gaji periode ini sudah difinalkan dan tidak bisa dihitung ulang');
    }

    const { start, end, employees, finalizedElsewhere, results } = await this.computePeriod(outlet, dto.year, dto.month);
    const ids = employees.map((e) => e.id);
    const data: Prisma.PayrollCreateManyInput[] = results.map(({ employee: e, result: r }) => {
      const { kasbonAllocations, kpi, kpiIncentive, ...amounts } = r;
      return {
        ...amounts,
        bonusIncentive: kpiIncentive,
        kpiScore: kpi.score,
        kpiGrade: kpi.grade,
        employeeId: e.id,
        outletId: outlet.id,
        periodYear: dto.year,
        periodMonth: dto.month,
        periodStart: start,
        periodEnd: end,
        kasbonAllocations,
      };
    });

    await this.prisma.$transaction([
      this.prisma.payroll.deleteMany({ where: { ...where, status: PayrollStatus.DRAFT } }),
      // Draf lama karyawan yang kini pindah cabang juga diganti
      this.prisma.payroll.deleteMany({
        where: { employeeId: { in: ids }, periodYear: dto.year, periodMonth: dto.month, status: PayrollStatus.DRAFT },
      }),
      this.prisma.payroll.createMany({ data }),
    ]);

    return { ...(await this.list(dto)), skipped: employees.filter((e) => finalizedElsewhere.has(e.id)).map((e) => e.fullName) };
  }

  /** KPI karyawan cabang untuk satu periode, dihitung dari data terkini (sama dengan rumus gaji). */
  async kpi(dto: PayrollPeriodDto) {
    const outlet = await this.outletOrThrow(dto.outletId);
    const { period, results } = await this.computePeriod(outlet, dto.year, dto.month);
    return {
      outlet: { id: outlet.id, name: outlet.name },
      period,
      incentiveGradeA: (await this.rulesFor(outlet.id)).kpiIncentiveGradeA,
      rows: results
        .map(({ employee, result }) => ({
          employee: { id: employee.id, fullName: employee.fullName },
          daysPresent: result.daysPresent,
          absentDays: result.absentDays,
          kpi: result.kpi,
          incentive: result.kpiIncentive,
        }))
        .sort((a, b) => Number(b.kpi.complete) - Number(a.kpi.complete) || b.kpi.score - a.kpi.score),
    };
  }

  /** Mengunci draf dan mencatat cicilan kasbon. */
  async finalize(actorId: string, dto: PayrollPeriodDto) {
    const where = { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month };
    await this.prisma.$transaction(async (tx) => {
      const drafts = await tx.payroll.findMany({ where: { ...where, status: PayrollStatus.DRAFT } });
      if (drafts.length === 0) throw new ConflictException('Tidak ada draf gaji yang bisa difinalkan untuk periode ini');

      const locked = await tx.payroll.updateMany({
        where: { id: { in: drafts.map((d) => d.id) }, status: PayrollStatus.DRAFT },
        data: { status: PayrollStatus.FINALIZED, finalizedAt: new Date(), finalizedById: actorId },
      });
      if (locked.count !== drafts.length) throw new ConflictException('Draf berubah saat difinalkan. Muat ulang lalu coba lagi.');

      for (const d of drafts) {
        for (const a of d.kasbonAllocations as { kasbonId: string; amount: number }[]) {
          const paid = await tx.kasbonLoan.updateMany({
            where: { id: a.kasbonId, isFullyPaid: false, remainingAmount: { gte: a.amount } },
            data: { remainingAmount: { decrement: a.amount } },
          });
          if (paid.count === 0) {
            throw new ConflictException('Sisa kasbon sudah berubah sejak draf dihitung. Hitung ulang gaji lalu finalkan.');
          }
          await tx.kasbonDeductionHistory.create({
            data: { kasbonLoanId: a.kasbonId, payrollId: d.id, amountDeducted: a.amount },
          });
        }
      }
      await tx.kasbonLoan.updateMany({ where: { isFullyPaid: false, remainingAmount: { lte: 0 } }, data: { isFullyPaid: true } });
    });
    return this.list(dto);
  }

  async markPaid(dto: PayrollPeriodDto) {
    const where = { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month };
    if (await this.prisma.payroll.count({ where: { ...where, status: PayrollStatus.DRAFT } })) {
      throw new ConflictException('Masih ada draf. Finalkan gaji sebelum menandai sudah dibayar.');
    }
    const res = await this.prisma.payroll.updateMany({
      where: { ...where, status: PayrollStatus.FINALIZED, isPaid: false },
      data: { isPaid: true, paidAt: new Date() },
    });
    if (res.count === 0) throw new ConflictException('Tidak ada gaji final yang belum dibayar untuk periode ini');
    return this.list(dto);
  }

  private async outletOrThrow(id: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    return outlet;
  }

  private async settingsRow() {
    return this.prisma.payrollSetting.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID }, update: {} });
  }

  private toRules(row: Omit<Awaited<ReturnType<PayrollService['settingsRow']>>, 'id'>): PayrollRules & { updatedAt: Date } {
    return {
      basicSalaryProbation: Number(row.basicSalaryProbation),
      basicSalaryRegular: Number(row.basicSalaryRegular),
      probationMonths: row.probationMonths,
      mealAllowancePerDay: Number(row.mealAllowancePerDay),
      latePenaltyPerMinute: Number(row.latePenaltyPerMinute),
      tenureAllowanceMonth7: Number(row.tenureAllowanceMonth7),
      tenureAllowanceMonth13: Number(row.tenureAllowanceMonth13),
      tenureAllowanceMonth19: Number(row.tenureAllowanceMonth19),
      tenureAllowanceStep: Number(row.tenureAllowanceStep),
      kasbonMaxPercent: row.kasbonMaxPercent,
      kpiIncentiveGradeA: Number(row.kpiIncentiveGradeA),
      familyAllowance: Number(row.familyAllowance),
      updatedAt: row.updatedAt,
    };
  }
}
