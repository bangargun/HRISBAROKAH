import { skipBreaksBetween } from '../breaks/break-skip.util';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { renderPayslips } from './payslip-pdf';
import { SlipRow, buildSlip, maskedAccount, rp } from './payslip-view';
import { AttendanceStatus, OutletKind, Payroll, Prisma, PayrollStatus, RequestStatus, RequestType, ExitReason, ExitStatus, ExitType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { KpiResult, OVERRIDE_KEYS, Overrides, PayrollInput, PayrollRules, SOP_FINES, SopFineCode, PayStage, FIRST_SALARY_FROM, addDays, addMonths, allocateKasbon, calculatePayroll, capKasbon, withManualDays, completedMonths, employeePeriod, kasbonWindow, overrideNet, payrollPeriod } from './payroll.calculator';
import { BUSINESS_TIMEZONE } from '../../common/utils/business-date.util';
import { holidaysBetween } from '../../common/utils/work-hours.util';
import { breakLateMinutes, effectiveBreakEnd } from '../breaks/break-late.util';
import { OfficePayrollAdjustmentDto, PayrollAdjustmentDto, PayrollPeriodDto, PayrollYearMonthDto, UpdatePayrollSettingsDto } from './payroll.dto';
import { manualDaysFor } from '../../common/utils/manual-attendance.util';
import { OFFICE_MANUAL_KEYS, OfficeManual, calculateOfficePayroll, officeNet, offBeyondQuota, officeWorkDays } from './office.calculator';
import { worksRestoDays } from '../../common/utils/office-days.util';
import { headsOf } from '../../common/utils/outlet-head.util';
import { CrewKpiService } from '../crew-kpi/crew-kpi.service';
import { AuthUser, allowedOutlets, assertNotOwn, assertOutletAccess } from '../../common/utils/outlet-scope.util';

const SETTINGS_ID = 'default';
const LEAVE_TYPES: RequestType[] = [
  RequestType.CUTI_TAHUNAN,
  RequestType.CUTI_KHUSUS,
  RequestType.IZIN,
  RequestType.SAKIT,
  // Off yang disetujui: dihitung hari off, bukan mangkir
  RequestType.OFF,
];
/** Supervisor dan Asisten Supervisor tidak kena potongan terlambat masuk. */
const LATE_EXEMPT_ROLES = ['AREA_MANAGER', 'ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE'];
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Penyesuaian manual HR di draf gaji; bertahan saat hitung ulang. */
// Lembur dihitung otomatis (lembur per hari × hari masuk, ada batas per periode), bukan isian manual
const MANUAL_EARNINGS = ['serviceCharge', 'otherEarning'] as const;
const MANUAL_DEDUCTIONS = ['sanctionDeduction', 'sopFineDeduction', 'stockFineDeduction', 'bpjsKesehatan', 'bpjsKetenagakerjaan', 'otherDeduction'] as const;
/** Pendapatan di luar gaji (tidak ikut gaji bersih yang ditransfer). */
const OUTSIDE_SALARY = ['monthlyBonus', 'dailyBonus'] as const;
const clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false });
/** Leader (Kepala Cabang/Produksi/Layanan): peran Kepala Cabang atau jabatan "Kepala" / "Leader". */
const isLeader = (role: string | undefined, title: string | undefined) => role === 'STORE_MANAGER' || /kepala|leader/i.test(title ?? '');
/** Mulai gaji Januari 2027 insentif Kepala Cabang dari scorecard, bukan KPI kru; gaji sebelumnya tetap aturan lama. */
const headRuleApplies = (year: number) => year >= 2027;
const MONTH_LABEL = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DATE_LABEL = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
type ManualKey = (typeof MANUAL_EARNINGS)[number] | (typeof MANUAL_DEDUCTIONS)[number];
type Amounts = Partial<Record<ManualKey, Prisma.Decimal | number | string | null>>;
const num = (v: unknown) => Number(v ?? 0);
/** Selisih gaji bersih akibat penyesuaian manual (pendapatan − potongan). */
function manualNet(row: Amounts) {
  return MANUAL_EARNINGS.reduce((n, k) => n + num(row[k]), 0) - MANUAL_DEDUCTIONS.reduce((n, k) => n + num(row[k]), 0);
}
/** Pendapatan dan potongan satu baris gaji, untuk total. */
export function payrollTotals(r: Record<string, unknown>) {
  const gross = ['basicSalary', 'mealAllowance', 'tenureAllowance', 'familyAllowance', 'attendanceAllowance', 'overtimePay', 'bonusIncentive', 'transportAllowance', ...MANUAL_EARNINGS].reduce((n, k) => n + num(r[k]), 0);
  const deductions = ['unpaidDeduction', 'latePenalty', 'breakLatePenalty', 'offFine', 'officeAbsentDeduction', ...MANUAL_DEDUCTIONS].reduce((n, k) => n + num(r[k]), 0);
  // Lembur tunai dihitung otomatis, jadi tidak ikut daftar isian HR di atas
  const outside = [...OUTSIDE_SALARY, 'cashOvertime'].reduce((n, k) => n + num(r[k]), 0);
  return { gross, deductions, kasbon: num(r.kasbonDeduction), net: num(r.netSalary), outside };
}

const stageOfRow = (r: { breakdown: Prisma.JsonValue }) => (r.breakdown as { stage?: PayStage } | null)?.stage;
/** Periode outlet dari baris gajinya; gaji pertama/kedua karyawan baru punya tanggal sendiri, jadi dilewati. */
function periodOf(rows: Payroll[], year: number, month: number, cutoffDay: number) {
  const row = rows.find((r) => !stageOfRow(r));
  return row ? { start: ymd(row.periodStart), end: ymd(row.periodEnd) } : payrollPeriod(year, month, cutoffDay);
}
/** Baris yang menentukan status periode: sesudah outlet final, gaji pertama yang belum genap 1 bulan tidak dihitung. */
const countedRows = (rows: Payroll[]) =>
  rows.some((r) => r.status === PayrollStatus.FINALIZED) ? rows.filter((r) => r.status === PayrollStatus.FINALIZED || ymd(r.periodEnd) < businessDateString()) : rows;

const pickPersonal = (k: KpiResult) => ({ disciplineIn: k.disciplineIn, disciplineBreak: k.disciplineBreak, attitude: k.attitude });

/** Gaji periode terakhir tidak dibayar (kesepakatan kontrak): mengundurkan diri, atau PHK karena tindak pidana terbukti. PHK lain: prorata. */
const noFinalPay = (e: { type: ExitType; reason: ExitReason }) => e.type === ExitType.RESIGN || e.reason === ExitReason.CRIME;

@Injectable()
export class PayrollService {
  private slipSecret: string;

  constructor(
    private prisma: PrismaService,
    config: ConfigService,
    private crewKpi: CrewKpiService,
  ) {
    this.slipSecret = `payslip-file:${config.getOrThrow<string>('JWT_SECRET')}`;
  }

  // ---------- Slip gaji PDF ----------

  private slipInclude = {
    employee: { select: { fullName: true, nik: true, bankName: true, bankAccountNumber: true, bankAccountHolder: true, position: { select: { title: true } } } },
    outlet: { select: { name: true } },
  } as const;

  private async pdfFor(rows: Prisma.PayrollGetPayload<{ include: PayrollService['slipInclude'] }>[]) {
    if (!rows.length) throw new NotFoundException('Belum ada gaji untuk dibuat slipnya');
    const rules = await this.rulesFor(rows[0].outletId);
    return renderPayslips(
      rows.map((r) => ({ row: r, slip: buildSlip(r as SlipRow), account: maskedAccount(r.employee), employee: r.employee, outletName: r.outlet.name })),
      rules,
    );
  }

  private slipFileName(r: { periodYear: number; periodMonth: number; employee: { fullName: string } }) {
    return `Slip Gaji ${r.employee.fullName} ${r.periodYear}-${String(r.periodMonth).padStart(2, '0')}.pdf`;
  }

  /** Slip satu karyawan (HR). */
  async slipPdf(actor: AuthUser, id: string) {
    const row = await this.prisma.payroll.findUnique({ where: { id }, include: this.slipInclude });
    if (!row) throw new NotFoundException('Gaji tidak ditemukan');
    assertOutletAccess(actor, row.outletId, 'Anda tidak punya izin untuk cabang ini');
    return { data: await this.pdfFor([row]), fileName: this.slipFileName(row) };
  }

  /** Semua slip satu cabang dan periode dalam satu PDF (HR). */
  async slipsPdf(dto: PayrollPeriodDto, actor?: AuthUser) {
    if (actor) assertOutletAccess(actor, dto.outletId, 'Anda tidak punya izin untuk cabang ini');
    const outlet = await this.outletOrThrow(dto.outletId);
    const rows = await this.prisma.payroll.findMany({
      where: { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month },
      include: this.slipInclude,
      orderBy: { employee: { fullName: 'asc' } },
    });
    return { data: await this.pdfFor(rows), fileName: `Slip Gaji ${outlet.name} ${dto.year}-${String(dto.month).padStart(2, '0')}.pdf` };
  }

  private signSlip(id: string, exp: number) {
    return createHmac('sha256', this.slipSecret).update(`${id}.${exp}`).digest('base64url');
  }

  /** Tautan bertanda tangan (10 menit) untuk slip final milik karyawan yang login. */
  async mySlipLink(userId: string, id: string) {
    const row = await this.prisma.payroll.findFirst({ where: { id, employee: { userId }, status: PayrollStatus.FINALIZED } });
    if (!row) throw new NotFoundException('Slip tidak ditemukan atau belum final');
    const exp = Math.floor(Date.now() / 1000) + 10 * 60;
    return { path: `/payroll/slip/${id}/file?exp=${exp}&sig=${this.signSlip(id, exp)}` };
  }

  async signedSlip(id: string, exp: string | undefined, sig: string | undefined) {
    const expNum = Number(exp);
    const given = Buffer.from(sig ?? '');
    const expected = Buffer.from(Number.isInteger(expNum) ? this.signSlip(id, expNum) : '');
    if (!Number.isInteger(expNum) || expNum < Date.now() / 1000 || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ForbiddenException('Tautan slip sudah kedaluwarsa. Buka lagi dari aplikasi.');
    }
    const row = await this.prisma.payroll.findFirst({ where: { id, status: PayrollStatus.FINALIZED }, include: this.slipInclude });
    if (!row) throw new NotFoundException('Slip tidak ditemukan');
    return { data: await this.pdfFor([row]), fileName: this.slipFileName(row) };
  }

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
    this.refreshing.clear(); // angka berubah: rekap berjalan dihitung ulang di permintaan berikutnya
    return this.outletSettings(outletId);
  }

  /** Hapus pengaturan khusus: cabang kembali memakai Standar. */
  async resetOutletSettings(outletId: string) {
    await this.outletOrThrow(outletId);
    await this.prisma.outletPayrollSetting.deleteMany({ where: { outletId } });
    this.refreshing.clear();
    return this.outletSettings(outletId);
  }

  /**
   * Batas kasbon karyawan: persen "Batas kasbon" dari gaji pokok penuh sesuai masa kerja hari ini
   * (gaji pokok masa percobaan atau tetap, sama dengan rumus gaji), memakai angka cabang asalnya.
   */
  async kasbonLimit(joinDate: Date, outletId: string) {
    const [rules, outlet] = await Promise.all([this.rulesFor(outletId), this.outletOrThrow(outletId)]);
    const today = businessDateString();
    const months = completedMonths(ymd(joinDate), today);
    const basicSalary = months < rules.probationMonths ? rules.basicSalaryProbation : rules.basicSalaryRegular;
    const window = kasbonWindow(today, outlet.paydayDay, rules.kasbonOpenAfterPayday, rules.kasbonCloseBeforePayday);
    return {
      basicSalary,
      percent: rules.kasbonMaxPercent,
      maxAmount: Math.floor((basicSalary * rules.kasbonMaxPercent) / 100),
      // Jendela pengajuan yang sedang / akan berlaku, dan tanggal paling awal boleh kasbon menurut masa kerja
      window,
      eligibleFrom: addMonths(ymd(joinDate), rules.kasbonMinMonths),
    };
  }

  async updateSettings(actorId: string, dto: UpdatePayrollSettingsDto) {
    await this.settingsRow();
    const row = await this.prisma.payrollSetting.update({
      where: { id: SETTINGS_ID },
      data: { ...dto, updatedById: actorId },
    });
    this.refreshing.clear();
    return this.toRules(row);
  }

  /**
   * Daftar gaji satu cabang. Periode resto yang sudah mulai dan belum final dihitung ulang otomatis
   * (paling sering sekali per menit) sehingga draf selalu menjadi rekap berjalan per hari ini.
   */
  async list(dto: PayrollPeriodDto, actor?: AuthUser) {
    if (actor) assertOutletAccess(actor, dto.outletId, 'Anda tidak punya izin untuk cabang ini');
    await this.refreshDraft(dto);
    return this.read(dto);
  }

  private readonly logger = new Logger(PayrollService.name);
  private refreshing = new Map<string, { at: number; run: Promise<unknown> }>();

  /** Hitung ulang draf berjalan bila sudah lewat 1 menit sejak hitung terakhir; satu proses per cabang-periode. */
  private async refreshDraft(dto: PayrollPeriodDto) {
    const key = `${dto.outletId}|${dto.year}|${dto.month}`;
    const last = this.refreshing.get(key);
    if (last && Date.now() - last.at < 60_000) return last.run;
    const run = (async () => {
      const outlet = await this.outletOrThrow(dto.outletId);
      if (outlet.kind === OutletKind.KANTOR) return;
      if (payrollPeriod(dto.year, dto.month, outlet.payrollCutoffDay).start > businessDateString()) return;
      const where = { outletId: outlet.id, periodYear: dto.year, periodMonth: dto.month };
      if ((await this.prisma.payroll.count({ where: { ...where, status: PayrollStatus.FINALIZED } })) && !(await this.hasOpenFirstPay(outlet, dto))) return;
      await this.recalculate(outlet, dto);
    })().catch((e) => {
      // Gagal hitung ulang tidak menghalangi membaca draf terakhir; dicoba lagi di permintaan berikutnya
      this.refreshing.delete(key);
      this.logger.warn(`Hitung ulang draf ${key} gagal: ${(e as Error).message}`);
    });
    this.refreshing.set(key, { at: Date.now(), run });
    return run;
  }

  /** Masih ada karyawan baru yang gaji pertamanya (genap 1 bulan) belum final, walau periode outletnya sudah. */
  private async hasOpenFirstPay(outlet: { id: string; kind: OutletKind; payrollCutoffDay: number }, dto: PayrollPeriodDto) {
    if (outlet.kind === OutletKind.KANTOR) return false;
    const { start, end } = payrollPeriod(dto.year, dto.month, outlet.payrollCutoffDay);
    const from = start > FIRST_SALARY_FROM ? start : FIRST_SALARY_FROM;
    return (
      (await this.prisma.employeeProfile.count({
        where: {
          outletId: outlet.id,
          joinDate: { gte: toDateOnly(from), lte: businessDateTime(end, '23:59') },
          payrolls: { none: { periodYear: dto.year, periodMonth: dto.month, status: PayrollStatus.FINALIZED } },
        },
      })) > 0
    );
  }

  private async read(dto: PayrollPeriodDto) {
    const outlet = await this.outletOrThrow(dto.outletId);
    const rows = await this.prisma.payroll.findMany({
      where: { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month },
      include: { employee: { select: { id: true, userId: true, nik: true, fullName: true, joinDate: true, position: { select: { title: true } } } } },
      orderBy: { employee: { fullName: 'asc' } },
    });
    // Gaji yang sudah dihitung memakai periode saat itu, walau tanggal tutup buku kemudian diubah
    const period = periodOf(rows, dto.year, dto.month, outlet.payrollCutoffDay);
    const excluded = await this.prisma.payrollExclusion.findMany({
      where: { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month },
      include: { employee: { select: { fullName: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return {
      outlet: { id: outlet.id, name: outlet.name, payrollCutoffDay: outlet.payrollCutoffDay, kind: outlet.kind },
      period,
      rows: rows.map((r) => ({ ...r, slip: buildSlip(r as SlipRow) })),
      excluded: excluded.map((x) => ({ id: x.id, employeeId: x.employeeId, fullName: x.employee.fullName, createdAt: x.createdAt })),
    };
  }

  /** Rekap gaji semua cabang aktif (dan cabang nonaktif yang punya gaji) untuk satu bulan. */
  async overview(actor: AuthUser, dto: PayrollYearMonthDto) {
    const allowed = allowedOutlets(actor);
    const outlets = await this.prisma.outlet.findMany({ where: allowed ? { id: { in: allowed } } : {}, select: { id: true, name: true, isActive: true, payrollCutoffDay: true }, orderBy: { name: 'asc' } });
    // Angka rekap ikut absen terbaru: periode berjalan, dan periode lama yang masih draf
    const drafts = await this.prisma.payroll.groupBy({ by: ['outletId'], where: { periodYear: dto.year, periodMonth: dto.month, status: PayrollStatus.DRAFT } });
    const hasDraft = new Set(drafts.map((d) => d.outletId));
    for (const o of outlets) {
      const running = o.isActive && payrollPeriod(dto.year, dto.month, o.payrollCutoffDay).end >= businessDateString();
      if (running || hasDraft.has(o.id)) await this.refreshDraft({ outletId: o.id, year: dto.year, month: dto.month });
    }
    const rows = await this.prisma.payroll.findMany({ where: { periodYear: dto.year, periodMonth: dto.month } });
    const zero = () => ({ employees: 0, gross: 0, deductions: 0, kasbon: 0, net: 0, outside: 0 });
    const total = zero();
    const result = [];
    for (const o of outlets) {
      const mine = rows.filter((r) => r.outletId === o.id);
      if (!o.isActive && mine.length === 0) continue;
      const sum = zero();
      for (const r of mine) {
        const t = payrollTotals(r);
        sum.employees++;
        sum.gross += t.gross;
        sum.deductions += t.deductions;
        sum.kasbon += t.kasbon;
        sum.net += t.net;
        sum.outside += t.outside;
      }
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += sum[k];
      const counted = countedRows(mine);
      const status =
        mine.length === 0 ? 'NONE' : counted.some((r) => r.status === PayrollStatus.DRAFT) ? 'DRAFT' : counted.every((r) => r.isPaid) ? 'PAID' : 'FINALIZED';
      const period = periodOf(mine, dto.year, dto.month, o.payrollCutoffDay);
      result.push({ outlet: { id: o.id, name: o.name }, period, status, ...sum });
    }
    return { year: dto.year, month: dto.month, total, outlets: result };
  }

  private async draftOrThrow(id: string, actor?: AuthUser) {
    const row = await this.prisma.payroll.findUnique({ where: { id }, include: { employee: { select: { userId: true } } } });
    if (!row) throw new NotFoundException('Gaji tidak ditemukan');
    if (actor) {
      assertOutletAccess(actor, row.outletId, 'Anda tidak punya izin untuk cabang ini');
      assertNotOwn(actor, row.employee.userId, 'Anda tidak bisa mengubah gaji Anda sendiri');
    }
    if (row.status !== PayrollStatus.DRAFT) throw new ConflictException('Gaji yang sudah final tidak bisa diubah atau dihapus');
    const { employee, ...payroll } = row;
    return payroll;
  }

  /** Kasbon berjalan yang sudah cair paling lambat `end`. */
  private activeLoans(end: string) {
    return {
      isFullyPaid: false,
      remainingAmount: { gt: 0 },
      disbursedAt: { not: null, lte: businessDateTime(end, '23:59') },
      request: { status: RequestStatus.DISBURSED },
    };
  }

  private parseOverrides(raw: Record<string, unknown>): Overrides {
    return Object.fromEntries(
      Object.entries(raw).map(([k, v]) => {
        if (!(OVERRIDE_KEYS as string[]).includes(k)) throw new BadRequestException('Bagian gaji tidak dikenal');
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000_000_000) throw new BadRequestException('Nominal harus angka 0 atau lebih');
        return [k, Math.round(v)];
      }),
    );
  }

  /** Simpan penyesuaian manual satu draf; gaji bersih dihitung dari angka otomatis + penyesuaian. */
  async adjust(actor: AuthUser, id: string, dto: PayrollAdjustmentDto) {
    const row = await this.draftOrThrow(id, actor);
    if (row.isOffice) throw new BadRequestException('Gaji staf kantor diubah lewat isian gaji kantor');
    const note = dto.adjustmentNote?.trim() || null;
    const rules = await this.rulesFor(row.outletId);
    const seen = new Set<string>();
    const sopFines = (dto.sopFines ?? [])
      .filter((f) => f.qty > 0)
      .map((f) => {
        if (!(f.code in SOP_FINES) || seen.has(f.code)) throw new BadRequestException('Jenis denda SOP tidak dikenal');
        seen.add(f.code);
        const amount = Math.round(rules[SOP_FINES[f.code as SopFineCode].rule] * f.qty);
        return { code: f.code, qty: f.qty, amount };
      });
    const amounts = {
      serviceCharge: dto.serviceCharge,
      otherEarning: dto.otherEarning,
      sanctionDeduction: dto.sanctionDeduction,
      sopFineDeduction: sopFines.reduce((n, f) => n + f.amount, 0),
      stockFineDeduction: dto.stockFineDeduction ?? 0,
      bpjsKesehatan: dto.bpjsKesehatan,
      bpjsKetenagakerjaan: dto.bpjsKetenagakerjaan,
      otherDeduction: dto.otherDeduction,
    };
    const extras = { monthlyBonus: dto.monthlyBonus ?? 0, dailyBonus: dto.dailyBonus ?? 0 };
    const before = row.overrides as Overrides;
    const overrides = dto.overrides ? this.parseOverrides(dto.overrides) : before;
    if (([...Object.values(amounts), ...Object.values(extras)].some((v) => v > 0) || Object.keys(overrides).length) && !note) {
      throw new BadRequestException('Isi catatan penyesuaian, misalnya "lembur 17 Agustus"');
    }
    if (overrides.kasbonDeduction != null && overrides.kasbonDeduction !== before.kasbonDeduction) {
      const loans = await this.prisma.kasbonLoan.aggregate({ where: { employeeId: row.employeeId, ...this.activeLoans(ymd(row.periodEnd)) }, _sum: { remainingAmount: true } });
      const left = Number(loans._sum.remainingAmount ?? 0);
      if (overrides.kasbonDeduction > left) throw new BadRequestException(left ? `Cicilan kasbon paling banyak sisa kasbonnya, ${rp(left)}` : 'Karyawan ini tidak punya kasbon yang berjalan');
    }
    // Angka otomatis = hasil hitung asli, bukan angka yang sedang diganti
    const auto = { ...row, ...(row.breakdown as { auto?: Overrides } | null)?.auto };
    const kasbon = overrides.kasbonDeduction ?? Number(auto.kasbonDeduction);
    const net =
      Number(row.netSalary) + Number(row.kasbonDeduction) - manualNet(row) - overrideNet(auto, before) + manualNet(amounts) + overrideNet(auto, overrides) - kasbon;
    if (net < 0) throw new BadRequestException('Potongan melebihi gaji: gaji bersih akan minus');
    const res = await this.prisma.payroll.updateMany({
      where: { id, status: PayrollStatus.DRAFT, updatedAt: row.updatedAt },
      data: { ...amounts, ...extras, sopFines, adjustmentNote: note, netSalary: net, overrides },
    });
    if (res.count === 0) throw new ConflictException('Draf berubah saat disimpan. Muat ulang lalu coba lagi.');
    // Angka pengganti dan pembagian kasbonnya masuk ke kolom gaji lewat hitung ulang
    if (Object.keys(overrides).length || Object.keys(before).length) {
      await this.recalculate(await this.outletOrThrow(row.outletId), { outletId: row.outletId, year: row.periodYear, month: row.periodMonth });
    }
    return this.read({ outletId: row.outletId, year: row.periodYear, month: row.periodMonth });
  }

  /** Isian manual gaji staf Kantor (jadi template bulan berikutnya); potongan alpa tetap otomatis. */
  async adjustOffice(actor: AuthUser, id: string, dto: OfficePayrollAdjustmentDto) {
    const row = await this.draftOrThrow(id, actor);
    if (!row.isOffice) throw new BadRequestException('Baris ini bukan gaji staf kantor');
    const manual = Object.fromEntries(OFFICE_MANUAL_KEYS.map((k) => [k, dto[k]])) as unknown as OfficeManual;
    const res = await this.prisma.payroll.updateMany({
      where: { id, status: PayrollStatus.DRAFT, updatedAt: row.updatedAt },
      data: { ...manual, adjustmentNote: dto.adjustmentNote?.trim() || null, netSalary: officeNet(manual, Number(row.officeAbsentDeduction)) },
    });
    if (res.count === 0) throw new ConflictException('Draf berubah saat disimpan. Muat ulang lalu coba lagi.');
    return this.read({ outletId: row.outletId, year: row.periodYear, month: row.periodMonth });
  }

  /** Keluarkan karyawan dari draf periode ini; tidak ikut saat hitung ulang sampai dikembalikan. */
  async exclude(actor: AuthUser, id: string) {
    const actorId = actor.id;
    const row = await this.draftOrThrow(id, actor);
    await this.prisma.$transaction([
      this.prisma.payrollExclusion.upsert({
        where: { employeeId_periodYear_periodMonth: { employeeId: row.employeeId, periodYear: row.periodYear, periodMonth: row.periodMonth } },
        create: { employeeId: row.employeeId, outletId: row.outletId, periodYear: row.periodYear, periodMonth: row.periodMonth, createdById: actorId },
        update: { outletId: row.outletId, createdById: actorId },
      }),
      this.prisma.payroll.deleteMany({ where: { id, status: PayrollStatus.DRAFT } }),
    ]);
    return this.read({ outletId: row.outletId, year: row.periodYear, month: row.periodMonth });
  }

  /** Kembalikan karyawan yang dikeluarkan; bila periode cabang belum final, draf dihitung ulang. */
  async restore(actor: AuthUser, exclusionId: string) {
    const x = await this.prisma.payrollExclusion.findUnique({ where: { id: exclusionId } });
    if (x) assertOutletAccess(actor, x.outletId, 'Anda tidak punya izin untuk cabang ini');
    if (!x) throw new NotFoundException('Data tidak ditemukan');
    const dto = { outletId: x.outletId, year: x.periodYear, month: x.periodMonth };
    if (await this.prisma.payroll.count({ where: { outletId: x.outletId, periodYear: x.periodYear, periodMonth: x.periodMonth, status: PayrollStatus.FINALIZED } })) {
      throw new ConflictException('Gaji periode ini sudah final; karyawan tidak bisa dikembalikan');
    }
    await this.prisma.payrollExclusion.delete({ where: { id: exclusionId } });
    const drafts = await this.prisma.payroll.count({ where: { outletId: x.outletId, periodYear: x.periodYear, periodMonth: x.periodMonth } });
    return drafts ? this.generate(dto) : this.list(dto);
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
    return rows.map(({ finalizedById, payslipPdfUrl, ...r }) => ({
      ...r,
      slip: buildSlip(r as SlipRow),
      periodStart: ymd(r.periodStart),
      periodEnd: ymd(r.periodEnd),
    }));
  }

  /**
   * Perhitungan bulan berjalan untuk karyawan yang login (rumus sama dengan hitung gaji HR, data sampai
   * hari ini, tidak disimpan) beserta urutan KPI kru satu cabang. `result` null bila karyawan tidak
   * dihitung di cabang ini (mis. gajinya periode ini sudah difinalkan di cabang lain).
   */
  /**
   * Potongan dan denda kehadiran periode berjalan untuk satu karyawan (tablet: rekap pribadi). Hanya
   * angka kehadiran, tanpa gaji pokok/tunjangan, karena dibuka di tablet bersama.
   */
  async attendanceFinesFor(employeeId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId }, select: { userId: true, outletId: true } });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const [cur, rules] = await Promise.all([this.myCurrent(profile.userId), this.rulesFor(profile.outletId)]);
    const p = cur.payslip;
    return {
      period: cur.period,
      asOf: cur.asOf,
      rules: {
        latePenaltyPerMinute: rules.latePenaltyPerMinute,
        breakLatePenaltyPerMinute: rules.breakLatePenaltyPerMinute,
        breakLateDailyTolerance: rules.breakLateDailyTolerance,
        breakLateMonthlyTolerance: rules.breakLateMonthlyTolerance,
        attendanceAllowancePerDay: rules.attendanceAllowancePerDay,
      },
      fines: p
        ? {
            daysPresent: p.daysPresent,
            lateMinutes: p.lateMinutes,
            latePenalty: p.latePenalty,
            breakLateMinutes: p.breakLateMinutes,
            breakLateCharged: p.breakLateCharged,
            breakLatePenalty: p.breakLatePenalty,
            unpaidLeaveDays: p.unpaidLeaveDays,
            absentDays: p.absentDays,
            offExcessDays: p.offExcessDays,
            unpaidDeduction: p.unpaidDeduction,
            offFine: p.offFine,
            kasbonDeduction: p.kasbonDeduction,
            attendanceAllowance: p.attendanceAllowance,
            breakdown: p.breakdown,
          }
        : null,
    };
  }

  async myCurrent(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      select: { id: true, joinDate: true, outlet: { select: { id: true, name: true, payrollCutoffDay: true, kind: true } } },
    });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const today = businessDateString();
    let [year, month] = today.split('-').map(Number);
    if (today > payrollPeriod(year, month, profile.outlet.payrollCutoffDay).end) {
      [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
    }
    // Staf Kantor: gaji diisi manual HR, tanpa perkiraan, denda resto, atau KPI
    if (profile.outlet.kind === OutletKind.KANTOR) {
      return {
        outlet: profile.outlet.name,
        office: true,
        periodYear: year,
        periodMonth: month,
        period: payrollPeriod(year, month, profile.outlet.payrollCutoffDay),
        asOf: today,
        payslip: null,
        kpi: null,
        ranking: [],
      };
    }
    // Karyawan baru: selama gaji pertamanya (genap 1 bulan) masih berjalan, itulah yang ditampilkan
    if (employeePeriod(ymd(profile.joinDate), year, month, profile.outlet.payrollCutoffDay).start > today) {
      [year, month] = month === 1 ? [year - 1, 12] : [year, month - 1];
    }
    const { period: outletPeriod, results } = await this.computePeriod(profile.outlet, year, month);
    const me = results.find((r) => r.employee.id === profile.id);
    const mine = me?.result ?? null;
    const period = me?.employee.period ?? outletPeriod;
    const sorted = results.filter((r) => !r.isHead).sort(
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
    // Draf berjalan (berisi isian HR seperti denda stok) bila ada; kalau belum, hasil hitung langsung
    await this.refreshDraft({ outletId: profile.outlet.id, year, month });
    const row = await this.prisma.payroll.findUnique({
      where: { employeeId_periodYear_periodMonth: { employeeId: profile.id, periodYear: year, periodMonth: month } },
    });
    let payslip: Record<string, unknown> | null = row && row.outletId === profile.outlet.id ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Prisma.Decimal ? Number(v) : v])) : null;
    if (!payslip && mine) {
      payslip = this.payrollAmounts(me!, year);
    }
    if (payslip) payslip.slip = buildSlip({ ...payslip, periodStart: period.start, periodEnd: period.end });
    return {
      outlet: profile.outlet.name,
      periodYear: year,
      periodMonth: month,
      period,
      asOf: today,
      payslip,
      joinDate: ymd(profile.joinDate),
      kpi: mine && !me!.isHead ? { ...mine.kpi, incentive: mine.kpiIncentive } : null,
      // Kepala Cabang dinilai dari hasil cabang: tampilkan scorecard Final terakhirnya, bukan KPI kru
      head: mine && me!.isHead ? { ...pickPersonal(mine.kpi), lastFinal: await this.lastHeadScore(profile.id) } : null,
      ranking,
      // Lembur tanpa istirahat: dibayar tunai kasir, tidak masuk gaji
      skipBreaks: await skipBreaksBetween(this.prisma, (id) => this.rulesFor(id).then((r) => r.skipBreakPerHour ?? 0), { employeeId: profile.id }, period.start, period.end),
    };
  }

  /** Karyawan yang digaji cabang ini untuk satu periode, dan yang gajinya sudah final di cabang lain. */
  private async periodEmployees(outlet: { id: string; payrollCutoffDay: number }, period: { start: string; end: string }, year: number, month: number, office = false) {
    const outletId = outlet.id;
    const start = toDateOnly(period.start);
    // Gaji pertama karyawan baru bisa melewati tutup buku, paling jauh sampai periode berikutnya
    const [nextYear, nextMonth] = month === 12 ? [year + 1, 1] : [year, month + 1];
    const end = toDateOnly(office ? period.end : payrollPeriod(nextYear, nextMonth, outlet.payrollCutoffDay).end);
    const exitInPeriod = { status: { not: ExitStatus.CANCELLED }, lastWorkingDate: { gte: start, lte: end } };
    const found = await this.prisma.employeeProfile.findMany({
      // Karyawan aktif, plus yang hari terakhir kerjanya jatuh di periode ini (sudah atau belum ditutup HR)
      where: {
        outletId,
        joinDate: { lte: businessDateTime(period.end, '23:59') },
        OR: [{ user: { isActive: true } }, { exits: { some: { ...exitInPeriod } } }],
      },
      select: {
        id: true,
        fullName: true,
        joinDate: true,
        maritalStatus: true,
        religion: true,
        positionId: true,
        position: { select: { title: true } },
        user: { select: { role: true, isActive: true } },
        exits: { where: exitInPeriod, orderBy: { lastWorkingDate: 'asc' }, select: { type: true, reason: true, lastWorkingDate: true } },
      },
    });
    // Gaji kedua menyambung dari gaji pertama yang sudah final, walau tanggal masuk atau tutup buku diubah sesudahnya
    const [prevYear, prevMonth] = month === 1 ? [year - 1, 12] : [year, month - 1];
    const paidBefore = new Map(
      (
        await this.prisma.payroll.findMany({
          where: { employeeId: { in: found.map((e) => e.id) }, periodYear: prevYear, periodMonth: prevMonth, status: PayrollStatus.FINALIZED },
          select: { employeeId: true, periodEnd: true },
        })
      ).map((p) => [p.employeeId, addDays(ymd(p.periodEnd), 1)]),
    );
    const employees = found.flatMap((e) => {
      const own: ReturnType<typeof employeePeriod> = office ? period : employeePeriod(ymd(e.joinDate), year, month, outlet.payrollCutoffDay);
      if (own.stage === 'SECOND') own.start = paidBefore.get(e.id) ?? own.start;
      const exits = e.exits.filter((x) => ymd(x.lastWorkingDate) <= own.end).slice(0, 1);
      if (!exits.length && !e.user?.isActive) return [];
      // Keluar sebelum gaji keduanya mulai: tidak ada lagi yang dihitung di periode ini
      if (own.stage && exits.length && ymd(exits[0].lastWorkingDate) < own.start) return [];
      return [{ ...e, exits, period: { start: own.start, end: own.end }, stage: own.stage }];
    });
    const ids = employees.map((e) => e.id);

    // Karyawan yang gajinya bulan ini sudah difinalkan di cabang lain (pindah cabang) dilewati
    const finalizedElsewhere = new Set(
      (
        await this.prisma.payroll.findMany({
          where: { employeeId: { in: ids }, periodYear: year, periodMonth: month, status: PayrollStatus.FINALIZED, NOT: { outletId } },
          select: { employeeId: true },
        })
      ).map((p) => p.employeeId),
    );
    return { employees, ids, finalizedElsewhere };
  }

  /**
   * Draf gaji staf Kantor. Angka manual dibawa dari draf periode ini (hitung ulang), atau dari gaji
   * kantor terakhir sebelumnya (template), atau gaji pokok sesuai masa kerja. Yang dihitung hanya alpa.
   */
  private async officeRows(outlet: { id: string; payrollCutoffDay: number }, year: number, month: number) {
    const period = payrollPeriod(year, month, outlet.payrollCutoffDay);
    const start = toDateOnly(period.start);
    const end = toDateOnly(period.end);
    const today = businessDateString();
    const { employees, ids, finalizedElsewhere } = await this.periodEmployees(outlet, period, year, month, true);
    const [rules, attendance, leaves, holidays, excluded, drafts, earlier] = await Promise.all([
      this.rulesFor(outlet.id),
      this.prisma.attendance.findMany({
        where: { employeeId: { in: ids }, date: { gte: start, lte: end }, clockInTime: { not: null } },
        select: { employeeId: true, date: true, lateMinutes: true },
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
      this.prisma.publicHoliday.findMany({ where: { religious: true, date: { gte: start, lte: end } }, select: { date: true } }),
      this.prisma.payrollExclusion.findMany({ where: { employeeId: { in: ids }, periodYear: year, periodMonth: month }, select: { employeeId: true } }),
      this.prisma.payroll.findMany({ where: { employeeId: { in: ids }, periodYear: year, periodMonth: month, status: PayrollStatus.DRAFT } }),
      this.prisma.payroll.findMany({
        where: {
          employeeId: { in: ids },
          isOffice: true,
          OR: [{ periodYear: { lt: year } }, { periodYear: year, periodMonth: { lt: month } }],
        },
        orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
      }),
    ]);
    const skip = new Set(excluded.map((x) => x.employeeId));
    const religious = holidays.map((h) => ymd(h.date));
    const manualDays = await manualDaysFor(this.prisma, ids, period.start, period.end);
    const pick = (row: Record<string, unknown>) =>
      Object.fromEntries(OFFICE_MANUAL_KEYS.map((k) => [k, Number(row[k] ?? 0)])) as unknown as OfficeManual;

    const data: Prisma.PayrollCreateManyInput[] = [];
    for (const e of employees) {
      if (finalizedElsewhere.has(e.id) || skip.has(e.id)) continue;
      const exit = e.exits[0];
      if (exit && noFinalPay(exit)) continue;
      const draft = drafts.find((d) => d.employeeId === e.id && d.isOffice);
      const template = draft ?? earlier.find((p) => p.employeeId === e.id);
      const tenureMonths = completedMonths(ymd(e.joinDate), period.end);
      const manual: OfficeManual = template
        ? pick(template)
        : {
            basicSalary: tenureMonths < rules.probationMonths ? rules.basicSalaryProbation : rules.basicSalaryRegular,
            tenureAllowance: 0,
            transportAllowance: 0,
            bonusIncentive: 0,
            kasbonDeduction: 0,
          };
      const mine = attendance.filter((a) => a.employeeId === e.id);
      const excused = leaves
        .filter((l) => l.employeeId === e.id && l.startDate)
        .flatMap((l) => {
          const days: { date: string; kind: string }[] = [];
          for (let d = businessDateString(l.startDate!); d <= businessDateString(l.endDate ?? l.startDate!); d = ymd(new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000))) days.push({ date: d, kind: l.type });
          return days;
        });
      // Mengikuti hari resto: off yang disetujui bebas potongan sebanyak jatah, lebihnya dipotong seperti alpa
      const everyDay = worksRestoDays(e.user.role);
      const present = mine.map((a) => ymd(a.date));
      const inPeriod = (d: string) => d >= period.start && d <= period.end;
      const overOff = new Set(everyDay ? offBeyondQuota(excused.filter((x) => x.kind === RequestType.OFF && inPeriod(x.date)).map((x) => x.date), present, rules.offQuota) : []);
      const free = excused.filter((x) => !overOff.has(x.date));
      const r = calculateOfficePayroll({
        period,
        joinDate: ymd(e.joinDate),
        endDate: exit ? ymd(exit.lastWorkingDate) : null,
        religiousHolidays: religious,
        everyDay,
        presentDates: present,
        excusedDates: free.map((x) => x.date),
        manual,
        absentFine: rules.officeAbsentFine,
        today,
        autoStart: manualDays.autoStart,
        manualDays: manualDays.byEmployee.get(e.id) ?? [],
      });
      const workDays = new Set(officeWorkDays(period, ymd(e.joinDate), exit ? ymd(exit.lastWorkingDate) : null, religious, everyDay));
      const presentDates = new Set(r.presentDates);
      // Sama dengan hari hadir: sebelum absen otomatis mulai, telat diambil dari isian manual
      const { autoStart } = manualDays;
      const late = [
        ...mine.filter((a) => !autoStart || ymd(a.date) >= autoStart).map((a) => ({ date: ymd(a.date), minutes: a.lateMinutes })),
        ...(manualDays.byEmployee.get(e.id) ?? []).filter((m) => autoStart && m.date < autoStart && m.kind === 'TELAT').map((m) => ({ date: m.date, minutes: Math.max(1, m.lateMinutes) })),
      ].filter((l) => l.minutes > 0 && presentDates.has(l.date));
      const missed = new Map(
        [
          ...free.filter((x) => workDays.has(x.date) && !presentDates.has(x.date)).map((x) => ({ ...x, unpaid: false })),
          ...r.absentDates.map((date) => ({ date, kind: overOff.has(date) ? RequestType.OFF : 'MANGKIR', unpaid: true })),
        ].map((x) => [x.date, { ...x, dayType: 'WEEKDAY' }]),
      );
      data.push({
        ...manual,
        isOffice: true,
        // Hanya bagian kehadiran, untuk kalender slip
        breakdown: {
          presentDates: r.presentDates,
          late,
          days: Array.from(missed.values()),
        },
        officeAbsentDeduction: r.officeAbsentDeduction,
        netSalary: r.netSalary,
        tenureMonths,
        daysEmployed: r.workDays,
        daysPresent: r.daysPresent,
        absentDays: r.absentDays,
        lateMinutes: late.reduce((n, l) => n + l.minutes, 0),
        adjustmentNote: draft?.adjustmentNote ?? null,
        employeeId: e.id,
        outletId: outlet.id,
        periodYear: year,
        periodMonth: month,
        periodStart: start,
        periodEnd: end,
      });
    }
    return { ids, data, drafts, skipped: employees.filter((e) => finalizedElsewhere.has(e.id)).map((e) => e.fullName) };
  }

  /**
   * Hitung gaji (termasuk KPI) semua karyawan cabang untuk satu periode, tanpa menyimpan.
   * Dipakai oleh generate (draf gaji) dan layar KPI agar angkanya selalu sama.
   */
  /** KPI kru satu cabang (tanpa Kepala Cabang) untuk periode gaji (year, month), dihitung seperti gaji. Untuk dashboard. */
  async kpiFor(outlet: { id: string; payrollCutoffDay: number }, year: number, month: number) {
    const { results } = await this.computePeriod(outlet, year, month);
    return results.filter((r) => !r.isHead).map(({ employee, result }) => ({
      employeeId: employee.id,
      fullName: employee.fullName,
      score: result.kpi.score,
      grade: result.kpi.grade,
      complete: result.kpi.complete,
      /** Sudah ada data disiplin masuk; tanpa ini nilainya belum berarti apa-apa */
      attended: result.kpi.disciplineIn !== null,
    }));
  }

  private async computePeriod(outlet: { id: string; payrollCutoffDay: number }, year: number, month: number) {
    const period = payrollPeriod(year, month, outlet.payrollCutoffDay);
    const today = businessDateString();
    const { employees, ids, finalizedElsewhere } = await this.periodEmployees(outlet, period, year, month);
    // Data diambil sampai akhir periode terpanjang; tiap karyawan dihitung menurut periodenya sendiri
    const until = employees.reduce((d, e) => (e.period.end > d ? e.period.end : d), period.end);
    const start = toDateOnly(period.start);
    const end = toDateOnly(until);

    const [rules, attendance, schedules, leaves, kasbons, surveys, holidays] = await Promise.all([
      this.rulesFor(outlet.id),
      this.prisma.attendance.findMany({
        where: { employeeId: { in: ids }, date: { gte: start, lte: end }, clockInTime: { not: null } },
        select: {
          employeeId: true,
          date: true,
          clockInTime: true,
          clockOutTime: true,
          lateMinutes: true,
          status: true,
          breaks: { select: { isOverLimit: true, startBreak: true, endBreak: true } },
          outlet: {
            select: {
              breakLimitMins: true,
              weekdayWorkStart: true,
              weekdayWorkEnd: true,
              weekendWorkStart: true,
              weekendWorkEnd: true,
              holidayWorkStart: true,
              holidayWorkEnd: true,
            },
          },
        },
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
        select: { employeeId: true, type: true, startDate: true, endDate: true, sickType: true },
      }),
      this.prisma.kasbonLoan.findMany({
        where: {
          employeeId: { in: ids },
          ...this.activeLoans(until),
        },
        orderBy: { disbursedAt: 'asc' },
        select: { id: true, employeeId: true, monthlyDeduction: true, remainingAmount: true, amount: true, disbursedAt: true },
      }),
      this.prisma.survey360Response.groupBy({
        by: ['targetId'],
        where: { targetId: { in: ids }, periodYear: year, periodMonth: month },
        _avg: { average: true },
      }),
      holidaysBetween(this.prisma, period.start, until),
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

    // Tanggal yang jadwal cabangnya sudah disusun (ada kru cabang ini yang dijadwalkan)
    const rosterDates = Array.from(new Set(schedules.map((x) => ymd(x.date))));
    const surveyOf = new Map(surveys.map((s) => [s.targetId, s._avg.average]));
    const manualDays = await manualDaysFor(this.prisma, employees.map((e) => e.id), period.start, until);
    const heads = new Set((await headsOf(this.prisma, [outlet.id])).get(outlet.id)?.map((h) => h.id));
    const crewRule = await this.crewKpi.ruleFor(year, month);
    const crewParts: Awaited<ReturnType<CrewKpiService['collect']>> = new Map();
    if (crewRule) {
      const groups = new Map<string, typeof employees>();
      for (const e of employees) if (!heads.has(e.id) && !finalizedElsewhere.has(e.id)) groups.set(e.period.start + e.period.end, [...(groups.get(e.period.start + e.period.end) ?? []), e]);
      for (const crew of groups.values()) for (const [id, parts] of await this.crewKpi.collect(outlet.id, crew, crew[0].period, year, month, crewRule.minTasks)) crewParts.set(id, parts);
    }
    const headRule = headRuleApplies(year);
    const [headYear, headMonth] = month === 1 ? [year - 1, 12] : [year, month - 1];
    const headLabel = MONTH_LABEL.format(Date.UTC(headYear, headMonth - 1, 1));
    // Insentif melekat pada orang yang memimpin saat scorecard divalidasi, di cabang mana pun ia sekarang
    const headSheets = headRule
      ? await this.prisma.kpiSheet.findMany({
          where: { scorecard: 'OUTLET_HEAD', year: headYear, month: headMonth, status: 'FINAL', headIds: { hasSome: ids } },
          select: { headIds: true, score: true, grade: true },
          orderBy: { score: 'desc' },
        })
      : [];
    const results: { employee: (typeof employees)[number]; isHead: boolean; kasbons: PayrollInput['kasbons']; result: ReturnType<typeof calculatePayroll> }[] = [];
    for (const e of employees) {
      if (finalizedElsewhere.has(e.id)) continue;
      // Gaji keduanya belum mulai: gaji pertama masih berjalan di bulan gaji sebelumnya
      if (e.stage === 'SECOND' && e.period.start > today) continue;
      const exit = e.exits[0];
      if (exit && noFinalPay(exit)) continue;
      const headSheet = headSheets.find((h) => h.headIds.includes(e.id));
      const loans = (kasbonsBy.get(e.id) ?? []).map((k) => ({
        id: k.id,
        monthlyDeduction: Number(k.monthlyDeduction),
        remainingAmount: Number(k.remainingAmount),
        amount: Number(k.amount),
        disbursedAt: k.disbursedAt ? businessDateString(k.disbursedAt) : null,
      })).filter((k) => !k.disbursedAt || k.disbursedAt <= e.period.end);
      const r = calculatePayroll(rules, withManualDays({
        joinDate: ymd(e.joinDate),
        endDate: exit ? ymd(exit.lastWorkingDate) : null,
        maritalStatus: e.maritalStatus,
        isLeader: isLeader(e.user?.role, e.position?.title),
        ...(headRule && {
          isHead: heads.has(e.id),
          headMonth: headLabel,
          headScore: headSheet ? { label: headLabel, score: headSheet.score, grade: headSheet.grade } : null,
        }),
        holidays: Array.from(holidays),
        period: e.period,
        stage: e.stage,
        today,
        attendance: (attendanceBy.get(e.id) ?? []).map((a) => ({
          date: ymd(a.date),
          lateMinutes: a.lateMinutes,
          late: a.status === AttendanceStatus.LATE,
          clockIn: a.clockInTime ? clockFmt.format(a.clockInTime) : null,
        })),
        exemptLatePenalty: LATE_EXEMPT_ROLES.includes(e.user?.role ?? ''),
        breakLate: (attendanceBy.get(e.id) ?? [])
          .filter((a) => a.breaks.length > 0)
          .map((a) => ({
            date: ymd(a.date),
            minutes: a.breaks.reduce(
              (n, b) =>
                n +
                breakLateMinutes(
                  b.startBreak,
                  effectiveBreakEnd(b, a.clockOutTime, ymd(a.date), a.outlet, holidays, new Date()),
                  a.outlet.breakLimitMins,
                ),
              0,
            ),
          })),
        breakDays: (attendanceBy.get(e.id) ?? [])
          .filter((a) => a.breaks.length > 0)
          .map((a) => ({ date: ymd(a.date), overLimit: a.breaks.some((b) => b.isOverLimit) })),
        surveyAverage: surveyOf.get(e.id) ?? null,
        ...(crewRule && crewParts.has(e.id) && { crewKpi: { ...crewRule, parts: crewParts.get(e.id)! } }),
        scheduledDates: (schedulesBy.get(e.id) ?? []).map((s) => ymd(s.date)),
        rosterDates,
        approvedLeaves: (leavesBy.get(e.id) ?? [])
          .filter((l) => l.startDate)
          .map((l) => ({
            type: l.type,
            sickType: l.sickType,
            start: businessDateString(l.startDate!),
            end: businessDateString(l.endDate ?? l.startDate!),
          })),
        kasbons: loans,
      }, manualDays.autoStart, manualDays.byEmployee.get(e.id) ?? []));
      results.push({ employee: e, isHead: heads.has(e.id), kasbons: loans, result: r });
    }
    return { period, employees, finalizedElsewhere, results };
  }

  async generate(dto: PayrollPeriodDto) {
    const outlet = await this.outletOrThrow(dto.outletId);
    const period = payrollPeriod(dto.year, dto.month, outlet.payrollCutoffDay);
    if (period.start > businessDateString()) {
      throw new BadRequestException(`Periode ${period.start} s.d. ${period.end} belum dimulai`);
    }
    const where = { outletId: outlet.id, periodYear: dto.year, periodMonth: dto.month };
    if ((await this.prisma.payroll.count({ where: { ...where, status: PayrollStatus.FINALIZED } })) && !(await this.hasOpenFirstPay(outlet, dto))) {
      throw new ConflictException('Gaji periode ini sudah difinalkan dan tidak bisa dihitung ulang');
    }
    const skipped = await this.recalculate(outlet, dto);
    this.refreshing.set(`${dto.outletId}|${dto.year}|${dto.month}`, { at: Date.now(), run: Promise.resolve() });
    return { ...(await this.read(dto)), skipped };
  }

  /** Hitung dan simpan draf (penyesuaian manual draf lama dibawa); kembalikan nama yang sudah final di cabang lain. */
  private async recalculate(outlet: Awaited<ReturnType<PayrollService['outletOrThrow']>>, dto: PayrollPeriodDto): Promise<string[]> {
    if (outlet.kind === OutletKind.KANTOR) {
      const office = await this.officeRows(outlet, dto.year, dto.month);
      const seen = new Map(office.drafts.map((d) => [d.id, d.updatedAt.getTime()]));
      await this.saveDrafts(dto, office.ids, (rows) => {
        // Isian manual ikut dihitung di officeRows: bila baru saja diubah, jangan ditimpa angka lama
        if (rows.some((r) => seen.has(r.id) && seen.get(r.id) !== r.updatedAt.getTime())) {
          throw new ConflictException('Draf berubah saat dihitung. Coba hitung ulang lagi.');
        }
        return office.data;
      });
      return office.skipped;
    }

    const { employees, finalizedElsewhere, results: all } = await this.computePeriod(outlet, dto.year, dto.month);
    // Outlet sudah final: yang masih boleh dihitung hanya gaji pertama karyawan baru yang belum final
    const finals = await this.prisma.payroll.findMany({ where: { outletId: outlet.id, periodYear: dto.year, periodMonth: dto.month, status: PayrollStatus.FINALIZED }, select: { employeeId: true } });
    const done = new Set(finals.map((f) => f.employeeId));
    const closed = done.size > 0;
    const results = closed ? all.filter(({ employee: e }) => e.stage === 'FIRST' && !done.has(e.id)) : all;
    const ids = (closed ? results.map((r) => r.employee) : employees).map((e) => e.id);
    const excluded = await this.prisma.payrollExclusion.findMany({
      where: { employeeId: { in: ids }, periodYear: dto.year, periodMonth: dto.month },
      select: { employeeId: true },
    });
    const skip = new Set(excluded.map((x) => x.employeeId));
    await this.saveDrafts(dto, ids, (previous) => {
      // Penyesuaian manual draf lama dibawa ke hasil hitung ulang
      const manualOf = new Map(
        previous.map((p) => [
          p.employeeId,
          {
            overrides: p.overrides as Overrides,
            ...(Object.fromEntries([...MANUAL_EARNINGS, ...MANUAL_DEDUCTIONS, ...OUTSIDE_SALARY].map((k) => [k, Number(p[k])])) as Record<ManualKey | (typeof OUTSIDE_SALARY)[number], number>),
            sopFines: p.sopFines as Prisma.InputJsonValue,
            adjustmentNote: p.adjustmentNote,
          },
        ]),
      );
      return results.filter(({ employee: e }) => !skip.has(e.id)).map((row) => {
        const e = row.employee;
        const { kasbonAllocations, breakdown, ...amounts } = this.payrollAmounts(row, dto.year);
        const manual = manualOf.get(e.id);
        // Kasbon dipotong paling akhir: hanya sebesar gaji yang tersisa setelah penyesuaian manual
        const overrides = manual?.overrides ?? {};
        const beforeKasbon = Math.max(0, amounts.netSalary + amounts.kasbonDeduction + (manual ? manualNet(manual) : 0) + overrideNet(amounts, overrides));
        const auto = capKasbon(kasbonAllocations, beforeKasbon);
        const kasbon = overrides.kasbonDeduction == null ? auto : capKasbon(allocateKasbon(row.kasbons, overrides.kasbonDeduction), beforeKasbon);
        const replaced = OVERRIDE_KEYS.filter((k) => overrides[k] != null);
        return {
          ...amounts,
          ...overrides,
          breakdown: {
            ...breakdown,
            ...(replaced.length && { auto: Object.fromEntries(replaced.map((k) => [k, k === 'kasbonDeduction' ? auto.total : amounts[k]])) }),
          } as unknown as Prisma.InputJsonValue,
          ...manual,
          kasbonDeduction: kasbon.total,
          netSalary: beforeKasbon - kasbon.total,
          employeeId: e.id,
          outletId: outlet.id,
          periodYear: dto.year,
          periodMonth: dto.month,
          periodStart: toDateOnly(e.period.start),
          periodEnd: toDateOnly(e.period.end),
          kasbonAllocations: kasbon.allocations,
        };
      });
    }, closed);

    return employees.filter((e) => finalizedElsewhere.has(e.id)).map((e) => e.fullName);
  }

  /**
   * Simpan hasil hitung ulang di baris draf yang sama, agar layar yang sedang terbuka tetap bisa menyimpan.
   * Draf dikunci dulu; `build` menerima isinya yang terbaru sehingga isian manual yang baru disimpan tidak tertimpa.
   */
  private async saveDrafts(dto: PayrollPeriodDto, ids: string[], build: (rows: Payroll[]) => Prisma.PayrollCreateManyInput[], onlyIds = false) {
    const period = { periodYear: dto.year, periodMonth: dto.month };
    await this.prisma.$transaction(async (tx) => {
      await this.lockDrafts(tx, dto, ids);
      const rows = await tx.payroll.findMany({
        where: { ...period, status: PayrollStatus.DRAFT, OR: [...(onlyIds ? [] : [{ outletId: dto.outletId }]), { employeeId: { in: ids } }] },
      });
      const data = build(rows);
      const kept = new Set<string>();
      const fresh: Prisma.PayrollCreateManyInput[] = [];
      for (const d of data) {
        // Pindah antara Kantor dan resto: komponen gajinya berbeda, jadi barisnya dibuat baru
        const row = rows.find((r) => r.employeeId === d.employeeId && r.isOffice === !!d.isOffice);
        if (row) {
          await tx.payroll.update({ where: { id: row.id }, data: d });
          kept.add(row.id);
        } else fresh.push(d);
      }

      // Kru yang pindah ke resto lain: drafnya beserta isian manual diserahkan ke cabang barunya
      const gone = rows.filter((r) => !kept.has(r.id));
      const moved = await tx.employeeProfile.findMany({
        where: { id: { in: gone.filter((r) => !r.isOffice).map((r) => r.employeeId) }, outletId: { not: dto.outletId }, outlet: { kind: { not: OutletKind.KANTOR } } },
        select: { id: true, outletId: true },
      });
      for (const m of moved) {
        const row = gone.find((r) => r.employeeId === m.id)!;
        // Cabang barunya sudah final: tetap digaji di cabang lama
        const closed = await tx.payroll.count({ where: { ...period, outletId: m.outletId, status: PayrollStatus.FINALIZED } });
        if (!closed) await tx.payroll.update({ where: { id: row.id }, data: { outletId: m.outletId } });
        kept.add(row.id);
      }
      await tx.payroll.deleteMany({ where: { id: { in: rows.filter((r) => !kept.has(r.id)).map((r) => r.id) } } });
      await tx.payroll.createMany({ data: fresh });
    });
  }

  /** Kunci baris draf satu periode sampai transaksi selesai: hitung ulang, ubah dan finalisasi tidak saling menimpa. */
  private lockDrafts(tx: Prisma.TransactionClient, dto: PayrollPeriodDto, ids: string[] = []) {
    return tx.$queryRaw`SELECT id FROM "Payroll" WHERE "periodYear" = ${dto.year} AND "periodMonth" = ${dto.month} AND status = 'DRAFT'
      AND ("outletId" = ${dto.outletId} OR "employeeId" = ANY(${ids}::text[])) ORDER BY id FOR UPDATE`;
  }

  /** Hasil hitung dalam bentuk kolom Payroll; sejak 2027 slip Kepala Cabang tidak memuat nilai KPI kru. */
  private payrollAmounts({ result, isHead }: { result: ReturnType<typeof calculatePayroll>; isHead: boolean }, year: number) {
    const { kpi, kpiIncentive, headIncentive, ...amounts } = result;
    const crew = !(isHead && headRuleApplies(year));
    return { ...amounts, bonusIncentive: kpiIncentive + headIncentive, kpiScore: crew ? kpi.score : null, kpiGrade: crew ? kpi.grade : null };
  }

  /** Scorecard Final terakhir milik karyawan ini sebagai Kepala Cabang. */
  private async lastHeadScore(employeeId: string) {
    return this.prisma.kpiSheet.findFirst({
      where: { scorecard: 'OUTLET_HEAD', status: 'FINAL', headIds: { has: employeeId } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      select: { year: true, month: true, score: true, grade: true },
    });
  }

  /** Catatan pribadi Kepala Cabang di periode gaji bulan itu; pelengkap scorecard, tidak masuk nilainya. */
  async headNotes(outletId: string, year: number, month: number) {
    const outlet = await this.outletOrThrow(outletId);
    const { period, results } = await this.computePeriod(outlet, year, month);
    const heads = results.filter((r) => r.isHead);
    const loans = await this.prisma.kasbonLoan.groupBy({
      by: ['employeeId'],
      where: { employeeId: { in: heads.map((h) => h.employee.id) }, isFullyPaid: false, disbursedAt: { not: null }, request: { status: RequestStatus.DISBURSED } },
      _sum: { remainingAmount: true },
    });
    return heads.map(({ employee, result }) => ({
      employeeId: employee.id,
      fullName: employee.fullName,
      period,
      ...pickPersonal(result.kpi),
      kasbonRemaining: Number(loans.find((l) => l.employeeId === employee.id)?._sum.remainingAmount ?? 0),
    }));
  }

  /** KPI kru cabang (tanpa Kepala Cabang) untuk satu periode, dihitung dari data terkini (sama dengan rumus gaji). */
  async kpi(dto: PayrollPeriodDto) {
    const outlet = await this.outletOrThrow(dto.outletId);
    const { period, results } = await this.computePeriod(outlet, dto.year, dto.month);
    return {
      outlet: { id: outlet.id, name: outlet.name },
      period,
      incentiveGradeA: (await this.rulesFor(outlet.id)).kpiIncentiveGradeA,
      /** Dinilai lewat scorecard Kepala Cabang */
      heads: results.filter((r) => r.isHead).map((r) => r.employee.fullName),
      rows: results
        .filter((r) => !r.isHead)
        .map(({ employee, result }) => ({
          employee: { id: employee.id, fullName: employee.fullName, position: employee.position?.title ?? '' },
          daysPresent: result.daysPresent,
          absentDays: result.absentDays,
          kpi: result.kpi,
          incentive: result.kpiIncentive,
        }))
        .sort((a, b) => Number(b.kpi.complete) - Number(a.kpi.complete) || b.kpi.score - a.kpi.score),
    };
  }

  /** Mengunci draf dan mencatat cicilan kasbon. */
  async finalize(actor: AuthUser, dto: PayrollPeriodDto) {
    const actorId = actor.id;
    const where = { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month };
    // Gaji pertama karyawan baru yang belum genap 1 bulan tetap draf, difinalkan belakangan
    const ended = { periodEnd: { lt: toDateOnly(businessDateString()) } };
    const own = await this.prisma.payroll.findFirst({ where: { ...where, status: PayrollStatus.DRAFT, employee: { userId: actorId } }, select: { periodEnd: true, breakdown: true } });
    if (own && (stageOfRow(own) !== 'FIRST' || own.periodEnd < ended.periodEnd.lt)) assertNotOwn(actor, actorId, 'Periode ini memuat gaji Anda sendiri; finalisasi harus dilakukan admin lain');
    await this.prisma.$transaction(async (tx) => {
      await this.lockDrafts(tx, dto);
      const open = await tx.payroll.findMany({ where: { ...where, status: PayrollStatus.DRAFT }, orderBy: { periodEnd: 'asc' } });
      if (open.length === 0) throw new ConflictException('Tidak ada draf gaji yang bisa difinalkan untuk periode ini');
      const drafts = open.filter((d) => d.periodEnd < ended.periodEnd.lt);
      if (drafts.length === 0) {
        throw new ConflictException(`Periode ini baru berakhir ${DATE_LABEL.format(open[0].periodEnd)}. Gaji bisa difinalkan mulai hari berikutnya.`);
      }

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
    return this.read(dto);
  }

  async markPaid(dto: PayrollPeriodDto) {
    const where = { outletId: dto.outletId, periodYear: dto.year, periodMonth: dto.month };
    if (await this.prisma.payroll.count({ where: { ...where, status: PayrollStatus.DRAFT, periodEnd: { lt: toDateOnly(businessDateString()) } } })) {
      throw new ConflictException('Masih ada draf. Finalkan gaji sebelum menandai sudah dibayar.');
    }
    const res = await this.prisma.payroll.updateMany({
      where: { ...where, status: PayrollStatus.FINALIZED, isPaid: false },
      data: { isPaid: true, paidAt: new Date() },
    });
    if (res.count === 0) throw new ConflictException('Tidak ada gaji final yang belum dibayar untuk periode ini');
    return this.read(dto);
  }

  private async outletOrThrow(id: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    return outlet;
  }

  private async settingsRow() {
    const upsert = () => this.prisma.payrollSetting.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID }, update: {} });
    try {
      return await upsert();
    } catch (e) {
      // Dua permintaan bersamaan sama-sama membuat baris pertama: yang kalah cukup membaca ulang
      if ((e as { code?: string }).code !== 'P2002') throw e;
      return upsert();
    }
  }

  private toRules(row: Omit<Awaited<ReturnType<PayrollService['settingsRow']>>, 'id' | 'attendanceAutoStart'>): PayrollRules & { updatedAt: Date } {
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
      kasbonOpenAfterPayday: row.kasbonOpenAfterPayday,
      kasbonCloseBeforePayday: row.kasbonCloseBeforePayday,
      kasbonMinMonths: row.kasbonMinMonths,
      kpiIncentiveGradeA: Number(row.kpiIncentiveGradeA),
      headIncentiveGradeA: Number(row.headIncentiveGradeA),
      familyAllowance: Number(row.familyAllowance),
      offQuota: row.offQuota,
      attendanceAllowancePerDay: Number(row.attendanceAllowancePerDay),
      weekendOffFine: Number(row.weekendOffFine),
      holidayOffFine: Number(row.holidayOffFine),
      excessOffFineStaff: Number(row.excessOffFineStaff),
      excessOffFineLeader: Number(row.excessOffFineLeader),
      fineShortNotice: Number(row.fineShortNotice),
      fineSickNoLetter: Number(row.fineSickNoLetter),
      fineHalfDay: Number(row.fineHalfDay),
      fineQuarterDay: Number(row.fineQuarterDay),
      breakLatePenaltyPerMinute: Number(row.breakLatePenaltyPerMinute),
      breakLateDailyTolerance: row.breakLateDailyTolerance,
      breakLateMonthlyTolerance: row.breakLateMonthlyTolerance,
      officeAbsentFine: Number(row.officeAbsentFine),
      overtimePerDay: Number(row.overtimePerDay),
      overtimeMaxPerPeriod: Number(row.overtimeMaxPerPeriod),
      cashOvertimePerHour: Number(row.cashOvertimePerHour),
      cashOvertimeHours: row.cashOvertimeHours,
      skipBreakPerHour: Number(row.skipBreakPerHour),
      updatedAt: row.updatedAt,
    };
  }
}
