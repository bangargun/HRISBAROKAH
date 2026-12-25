import { CREW_KPI_KEYS, CrewKpiKey, CrewPart, CrewWeights, crewScore } from '../crew-kpi/crew-kpi.rules';

/**
 * Perhitungan gaji tahap 1. Fungsi murni tanpa database agar setiap aturan di
 * docs/payroll-rules.md bisa diuji langsung. Nominal dalam rupiah (bilangan bulat).
 */

export interface PayrollRules {
  basicSalaryProbation: number;
  basicSalaryRegular: number;
  probationMonths: number;
  mealAllowancePerDay: number;
  latePenaltyPerMinute: number;
  tenureAllowanceMonth7: number;
  tenureAllowanceMonth13: number;
  tenureAllowanceMonth19: number;
  tenureAllowanceStep: number;
  kasbonMaxPercent: number;
  kasbonOpenAfterPayday: number;
  kasbonCloseBeforePayday: number;
  kasbonMinMonths: number;
  /** Insentif untuk KPI nilai A */
  kpiIncentiveGradeA: number;
  /** Insentif Kepala Cabang untuk scorecard nilai A */
  headIncentiveGradeA: number;
  /** Tunjangan keluarga per bulan untuk karyawan berstatus Menikah */
  familyAllowance: number;
  /** Jatah off reguler per periode (SOP-HR-001/003) */
  offQuota: number;
  /** Tunjangan kehadiran per jatah off yang tidak diambil */
  attendanceAllowancePerDay: number;
  /** Denda off di akhir pekan / libur nasional, per hari */
  weekendOffFine: number;
  holidayOffFine: number;
  /** Denda off melebihi jatah per hari (selain potongan gaji harian) */
  excessOffFineStaff: number;
  excessOffFineLeader: number;
  /** Denda SOP yang dipilih HR (nominal per kejadian) */
  fineShortNotice: number;
  fineSickNoLetter: number;
  fineHalfDay: number;
  fineQuarterDay: number;
  /** Terlambat kembali dari istirahat: potongan per menit, toleransi per hari dan per periode */
  breakLatePenaltyPerMinute: number;
  breakLateDailyTolerance: number;
  breakLateMonthlyTolerance: number;
  /** Potongan per hari alpa staf Kantor */
  officeAbsentFine: number;
  /** Lembur per hari masuk dan batasnya per periode (0 = cabang tanpa lembur) */
  overtimePerDay: number;
  overtimeMaxPerPeriod: number;
  /** Lembur akhir pekan & libur nasional: tarif per jam × jam per hari masuk, dibayar tunai di luar gaji (0 = tidak berlaku) */
  cashOvertimePerHour: number;
  cashOvertimeHours: number;
  /** Lembur tanpa istirahat per jam, dibayar tunai kasir; tidak dipakai hitung gaji */
  skipBreakPerHour?: number;
}

/**
 * Menit terlambat istirahat yang dipotong: menit di atas toleransi harian langsung dipotong; menit yang
 * ditoleransi dijumlah, dan setelah melewati toleransi periode sisanya ikut dipotong.
 */
export function breakLateCharges(days: { date: string; minutes: number }[], rules: Pick<PayrollRules, 'breakLateDailyTolerance' | 'breakLateMonthlyTolerance'>) {
  let quota = Math.max(0, rules.breakLateMonthlyTolerance);
  return [...days]
    .filter((d) => d.minutes > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => {
      const tolerated = Math.min(d.minutes, Math.max(0, rules.breakLateDailyTolerance), quota);
      quota -= tolerated;
      return { date: d.date, minutes: d.minutes, tolerated, charged: d.minutes - tolerated };
    });
}

/** Denda SOP yang dipilih HR di tombol Ubah; nominal dari aturan gaji. */
export const SOP_FINES = {
  SHORT_NOTICE: { label: 'Pengajuan off mendadak (< H-3)', rule: 'fineShortNotice' },
  SICK_NO_LETTER: { label: 'Sakit di weekend/libur nasional tanpa surat dokter', rule: 'fineSickNoLetter' },
  HALF_DAY: { label: 'Masuk 25–50% jam kerja di weekend/libur nasional', rule: 'fineHalfDay' },
  QUARTER_DAY: { label: 'Masuk < 25% jam kerja di weekend/libur nasional', rule: 'fineQuarterDay' },
} as const satisfies Record<string, { label: string; rule: keyof PayrollRules }>;
export type SopFineCode = keyof typeof SOP_FINES;

/** Jenis hari tidak masuk di rincian slip. */
export type MissedKind = 'OFF' | 'SAKIT' | 'IZIN' | 'CUTI_TAHUNAN' | 'CUTI_KHUSUS' | 'MANGKIR';

/** Angka hasil hitung yang boleh diganti HR di slip: 1 = pendapatan, -1 = potongan. Kasbon dihitung terpisah, paling akhir. */
export const OVERRIDABLE = {
  basicSalary: 1,
  mealAllowance: 1,
  tenureAllowance: 1,
  familyAllowance: 1,
  attendanceAllowance: 1,
  bonusIncentive: 1,
  overtimePay: 1,
  unpaidDeduction: -1,
  breakLatePenalty: -1,
  offFine: -1,
  kasbonDeduction: 0,
} as const;
export type OverrideKey = keyof typeof OVERRIDABLE;
export type Overrides = Partial<Record<OverrideKey, number>>;
export const OVERRIDE_KEYS = Object.keys(OVERRIDABLE) as OverrideKey[];

/** Selisih gaji sebelum kasbon akibat angka yang diganti HR. */
export function overrideNet(auto: Record<string, unknown>, overrides: Overrides) {
  return OVERRIDE_KEYS.reduce((n, k) => n + (overrides[k] == null ? 0 : OVERRIDABLE[k] * (overrides[k]! - Number(auto[k] ?? 0))), 0);
}

export interface PayrollBreakdown {
  /** Hasil hitung asli dari angka yang diganti HR, untuk slip dan tombol kembali ke otomatis */
  auto?: Overrides;
  /** Karyawan punya jadwal di periode ini; tanpa jadwal, aturan off dilewati. */
  hasRoster: boolean;
  offQuota: number;
  offTaken: number;
  weekendOffDays: number;
  holidayOffDays: number;
  offExcessDays: number;
  /** Jatah off yang tidak diambil (dasar tunjangan kehadiran) */
  unusedOff: number;
  isLeader: boolean;
  days: { date: string; kind: MissedKind; dayType: 'WEEKDAY' | 'WEEKEND' | 'HOLIDAY'; unpaid: boolean }[];
  late: { date: string; clockIn: string | null; minutes: number }[];
  /** Terlambat kembali dari istirahat per hari */
  breakLate: { date: string; minutes: number; tolerated: number; charged: number }[];
  /** Gaji harian (gaji pokok ÷ 30) dan hari yang dibayar sejauh ini; basicDays null = periode selesai (gaji pokok digenapkan) */
  dailyRate: number;
  basicDays: number | null;
  /** Hari masuk tepat waktu (dapat uang makan) */
  mealDays: number;
  /** Gaji pertama (genap 1 bulan sejak masuk) atau gaji kedua (sisa hari sampai tutup buku) karyawan baru */
  stage?: PayStage;
  /** Hari masuk di akhir pekan / libur nasional yang dapat lembur tunai, dan jam per harinya */
  cashOvertimeDays?: number;
  cashOvertimeHours?: number;
  /** Tanggal masuk, untuk kalender slip (tidak ada di gaji yang dihitung sebelum 22 Desember 2026) */
  presentDates?: string[];
  /** Sebab tunjangan keluarga nol, untuk slip (tidak ada di gaji yang dihitung sebelum 24 Desember 2026) */
  familyZeroNote?: string | null;
  /** Asal insentif Kepala Cabang, atau sebab belum dapat (mulai gaji Januari 2027) */
  headNote?: string | null;
}

export interface PayrollPeriod {
  start: string; // YYYY-MM-DD, inklusif
  end: string; // YYYY-MM-DD, inklusif
}
export type PayStage = 'FIRST' | 'SECOND';

export interface PayrollInput {
  joinDate: string; // YYYY-MM-DD
  /** Hari terakhir kerja (karyawan yang keluar), YYYY-MM-DD. */
  endDate?: string | null;
  /** Leader (Kepala Cabang/Produksi/Layanan): denda off melebihi jatah lebih besar. */
  isLeader?: boolean;
  /** Kepala Cabang: dinilai dari scorecard cabang, jadi tanpa insentif KPI kru. */
  isHead?: boolean;
  /** Scorecard Final bulan sebelumnya milik orang ini sebagai Kepala Cabang; `label` mis. "Desember 2026". */
  headScore?: { label: string; score: number | null; grade: string | null } | null;
  /** Bulan scorecard yang ditunggu, untuk keterangan slip bila belum Final. */
  headMonth?: string;
  /** Supervisor / Asisten Supervisor: tidak kena potongan terlambat masuk (menit tetap dicatat). */
  exemptLatePenalty?: boolean;
  /** Menit terlambat kembali dari istirahat per hari. */
  breakLate?: { date: string; minutes: number }[];
  /** Tanggal libur nasional (YYYY-MM-DD) di periode ini. */
  holidays?: string[];
  /** Status perkawinan di data karyawan; hanya "Menikah" yang mendapat tunjangan keluarga. */
  maritalStatus?: string | null;
  period: PayrollPeriod;
  /** Gaji pertama / kedua karyawan baru (lihat employeePeriod); gaji kedua dihitung sebanding harinya. */
  stage?: PayStage;
  /** Tanggal hari ini (zona bisnis); hari mangkir hanya dihitung sampai tanggal ini. */
  today: string;
  /** Tanggal-tanggal ada absen masuk, beserta menit terlambatnya (late = melewati toleransi). */
  attendance: { date: string; lateMinutes: number; late?: boolean; clockIn?: string | null }[];
  /** Hari yang ada istirahatnya; overLimit bila ada istirahat melewati batas cabang. */
  breakDays?: { date: string; overLimit: boolean }[];
  /** Rata-rata survei 360° (skala 1-5) untuk periode ini, null bila belum ada. */
  surveyAverage?: number | null;
  /** KPI kru rumus baru; `pays` = sudah dipakai untuk insentif (kalau tidak, hanya ditampilkan). */
  crewKpi?: { parts: Record<Exclude<CrewKpiKey, 'disciplineIn' | 'disciplineBreak'>, CrewPart>; weights: CrewWeights; pays: boolean };
  /** Tanggal yang dijadwalkan masuk. */
  scheduledDates: string[];
  /**
   * Tanggal yang jadwal cabangnya sudah dibuat (ada kru yang dijadwalkan). Hari tanpa jadwal cabang sama
   * sekali bukan off, karena jadwalnya belum disusun. Tidak diisi = semua hari dianggap sudah dijadwalkan.
   */
  rosterDates?: string[];
  /** Pengajuan yang sudah disetujui HR dan bersinggungan dengan periode. */
  approvedLeaves: { type: string; start: string; end: string; sickType?: string | null }[];
  /** Kasbon yang sudah dicairkan dan belum lunas, urut dari yang terlama. */
  kasbons: { id: string; monthlyDeduction: number; remainingAmount: number; amount?: number; disbursedAt?: string | null }[];
}

export interface PayrollResult {
  tenureMonths: number;
  daysEmployed: number;
  daysPresent: number;
  unpaidLeaveDays: number;
  absentDays: number;
  lateMinutes: number;
  basicSalary: number;
  mealAllowance: number;
  tenureAllowance: number;
  familyAllowance: number;
  attendanceAllowance: number;
  overtimePay: number;
  /** Dibayar tunai di hari lembur, di luar gaji bersih */
  cashOvertime: number;
  unpaidDeduction: number;
  offFine: number;
  offExcessDays: number;
  breakLateMinutes: number;
  breakLateCharged: number;
  breakLatePenalty: number;
  breakdown: PayrollBreakdown;
  latePenalty: number;
  kasbonDeduction: number;
  kasbonAllocations: KasbonAllocation[];
  kpi: KpiResult;
  kpiIncentive: number;
  headIncentive: number;
  netSalary: number;
}

/** Cicilan kasbon di gaji ini; loanAmount dan disbursedAt untuk rincian (data lama tanpa keduanya). */
export type KasbonAllocation = {
  kasbonId: string;
  amount: number;
  loanAmount?: number;
  disbursedAt?: string | null;
  /** Sisa kasbon setelah cicilan ini */
  remainingAfter?: number;
};

export type KpiGrade = 'A' | 'B' | 'C' | 'D';

export interface KpiResult {
  /** Hari tepat waktu ÷ (hari masuk + mangkir) × 100; null bila tidak ada hari kerja */
  disciplineIn: number | null;
  /** Hari istirahat sesuai batas ÷ hari istirahat × 100; null bila tidak pernah istirahat */
  disciplineBreak: number | null;
  /** Rata-rata survei 360° × 20; null bila belum ada survei */
  attitude: number | null;
  /** 100 bila bebas kasbon, 0 bila masih ada sisa kasbon */
  kasbon: number;
  score: number;
  /** Null bila belum lengkap: nilai huruf hanya untuk KPI dengan data disiplin masuk dan survei */
  grade: KpiGrade | null;
  /** Disiplin masuk dan sikap tersedia; syarat mendapat nilai dan insentif */
  complete: boolean;
  /** Rumus baru; bila `pays`, score/grade/complete di atas sudah memakai rumus ini */
  crew: CrewKpiResult | null;
}

export interface CrewKpiResult {
  parts: (CrewPart & { key: CrewKpiKey; weight: number })[];
  score: number;
  /** Null bila bobot yang terisi di bawah 70% */
  grade: KpiGrade | null;
  complete: boolean;
  filled: number;
  pays: boolean;
}

export const KPI_WEIGHTS = { disciplineIn: 0.3, disciplineBreak: 0.25, attitude: 0.35, kasbon: 0.1 } as const;

export function kpiGrade(score: number): KpiGrade {
  return score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : 'D';
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : null);

/** Nilai berbobot; komponen tanpa data dikeluarkan dan bobotnya dibagi ulang. */
export function kpiScore(parts: Omit<KpiResult, 'score' | 'grade' | 'complete' | 'crew'>) {
  let sum = 0;
  let weight = 0;
  for (const key of Object.keys(KPI_WEIGHTS) as (keyof typeof KPI_WEIGHTS)[]) {
    const v = parts[key];
    if (v === null) continue;
    sum += v * KPI_WEIGHTS[key];
    weight += KPI_WEIGHTS[key];
  }
  return weight ? round1(sum / weight) : 0;
}

export const MARRIED = 'Menikah';
const UNPAID_LEAVE_TYPES = new Set(['IZIN']);

function ymdToUtc(ymd: string) {
  return Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
}

function utcToYmd(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

function daysInclusive(from: string, to: string) {
  return Math.round((ymdToUtc(to) - ymdToUtc(from)) / 86_400_000) + 1;
}

function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = ymdToUtc(from); t <= ymdToUtc(to); t += 86_400_000) out.push(utcToYmd(t));
  return out;
}

function employmentDates(from: string, to: string) {
  return from > to ? [] : eachDate(from, to);
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export type DayKind = 'HADIR' | 'TELAT' | 'MANGKIR' | 'OFF' | 'BELUM' | 'CUTI_TAHUNAN' | 'CUTI_KHUSUS' | 'IZIN' | 'SAKIT';

/**
 * Status tiap tanggal untuk rekap Kehadiran, dengan aturan yang sama seperti calculatePayroll
 * (hadir, pengajuan, off, mangkir hanya untuk hari yang sudah lewat). null = jadwal belum disusun.
 */
export type ManualKind = 'HADIR' | 'TELAT' | 'ALPA' | 'OFF';
export interface ManualDay {
  date: string;
  kind: ManualKind;
  lateMinutes: number;
  /** Menit lewat batas istirahat cabang; null = jam istirahat tidak diisi */
  breakLateMinutes?: number | null;
  /** Isian beralasan: menggantikan absen otomatis walau sesudah tanggal mulai */
  override?: boolean;
}

/**
 * Sebelum `autoStart` hanya isian manual HR yang berlaku: absen, jadwal dan istirahat otomatis di
 * tanggal itu dibuang, lalu isian manual dijadikan bahan hitung (HADIR/TELAT = absen + dijadwalkan,
 * ALPA = dijadwalkan tanpa absen, OFF = hari jadwal tanpa masuk). Sel kosong tidak masuk roster,
 * sehingga tidak dihitung alpa maupun off. Sesudah autoStart (atau autoStart null = semua otomatis)
 * hanya isian `override` yang dipakai, menggantikan data otomatis tanggal itu.
 */
export function withManualDays<
  T extends {
    attendance: { date: string; lateMinutes: number; late?: boolean }[];
    scheduledDates: string[];
    rosterDates: string[];
    breakLate?: { date: string; minutes: number }[];
    breakDays?: { date: string; overLimit: boolean }[];
  },
>(input: T, autoStart: string | null, manual: ManualDay[]): T {
  const before = (d: string) => autoStart !== null && d < autoStart;
  const mine = manual.filter((m) => m.override || before(m.date));
  if (!autoStart && !mine.length) return input;
  const replaced = new Set(mine.map((m) => m.date));
  const auto = (d: string) => !before(d) && !replaced.has(d);
  const worked = mine.filter((m) => m.kind === 'HADIR' || m.kind === 'TELAT');
  const withBreak = worked.filter((m) => m.breakLateMinutes != null);
  return {
    ...input,
    attendance: [
      ...input.attendance.filter((a) => auto(a.date)),
      ...worked.map((m) => {
        const lateMinutes = m.kind === 'TELAT' ? Math.max(1, m.lateMinutes) : 0;
        return { date: m.date, lateMinutes, late: lateMinutes > 0 };
      }),
    ],
    scheduledDates: [...input.scheduledDates.filter(auto), ...mine.filter((m) => m.kind !== 'OFF').map((m) => m.date)],
    rosterDates: [...input.rosterDates.filter(auto), ...mine.map((m) => m.date)],
    ...(input.breakLate && {
      breakLate: [...input.breakLate.filter((b) => auto(b.date)), ...withBreak.map((m) => ({ date: m.date, minutes: m.breakLateMinutes! }))],
    }),
    ...(input.breakDays && {
      breakDays: [...input.breakDays.filter((b) => auto(b.date)), ...withBreak.map((m) => ({ date: m.date, overLimit: m.breakLateMinutes! > 0 }))],
    }),
  };
}

export function classifyDays(
  dates: string[],
  input: Pick<PayrollInput, 'today' | 'attendance' | 'scheduledDates' | 'rosterDates' | 'approvedLeaves'>,
): Record<string, DayKind | null> {
  const present = new Map(input.attendance.map((a) => [a.date, a.lateMinutes]));
  const leaveOn = new Map<string, string>();
  const approvedOff = new Set<string>();
  for (const l of input.approvedLeaves) {
    for (const d of eachDate(l.start, l.end)) {
      if (l.type === 'OFF') approvedOff.add(d);
      else if (!leaveOn.has(d)) leaveOn.set(d, l.type);
    }
  }
  const scheduled = new Set(input.scheduledDates);
  const rostered = input.rosterDates ? new Set(input.rosterDates) : null;
  const out: Record<string, DayKind | null> = {};
  for (const d of dates) {
    if (present.has(d)) out[d] = present.get(d)! > 0 ? 'TELAT' : 'HADIR';
    else if (leaveOn.has(d)) out[d] = leaveOn.get(d) as DayKind;
    else if (approvedOff.has(d)) out[d] = 'OFF';
    else if (scheduled.has(d)) out[d] = d < input.today ? 'MANGKIR' : 'BELUM';
    else out[d] = scheduled.size > 0 && (!rostered || rostered.has(d)) ? 'OFF' : null;
  }
  return out;
}

/** Periode gaji bulan `month` untuk tanggal tutup buku `cutoffDay` (1-31). */
export function payrollPeriod(year: number, month: number, cutoffDay: number): PayrollPeriod {
  const endDay = Math.min(cutoffDay, daysInMonth(year, month));
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevEndDay = Math.min(cutoffDay, daysInMonth(prevYear, prevMonth));
  const end = utcToYmd(Date.UTC(year, month - 1, endDay));
  const start = utcToYmd(Date.UTC(prevYear, prevMonth - 1, prevEndDay) + 86_400_000);
  return { start, end };
}

/** Periode gaji yang memuat tanggal `ymd`. */
export function payrollMonthOf(ymd: string, cutoffDay: number) {
  const [year, month] = ymd.split('-').map(Number);
  if (ymd <= payrollPeriod(year, month, cutoffDay).end) return { year, month };
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

/** Gaji pertama genap 1 bulan berlaku untuk yang masuk mulai tanggal ini; yang lebih dulu masuk tetap ikut tutup buku sejak awal. */
export const FIRST_SALARY_FROM = '2026-12-25';

/**
 * Periode gaji satu karyawan (SOP-HR-004). Gaji pertama = tanggal masuk sampai genap 1 bulan, dicatat di bulan
 * gaji tempat tanggal masuknya jatuh; gaji kedua = hari berikutnya sampai tutup buku outlet; lalu ikut outlet.
 */
export function employeePeriod(joinDate: string, year: number, month: number, cutoffDay: number): PayrollPeriod & { stage?: PayStage } {
  const regular = payrollPeriod(year, month, cutoffDay);
  if (joinDate < FIRST_SALARY_FROM || joinDate > regular.end) return regular;
  const first = payrollMonthOf(joinDate, cutoffDay);
  const cutoff = payrollPeriod(first.year, first.month, cutoffDay).end;
  const monthEnd = addDays(addMonths(joinDate, 1), -1);
  const firstEnd = monthEnd > cutoff ? monthEnd : cutoff;
  if (first.year === year && first.month === month) return { start: joinDate, end: firstEnd, stage: 'FIRST' };
  return firstEnd >= regular.start ? { start: addDays(firstEnd, 1), end: regular.end, stage: 'SECOND' } : regular;
}

export function addDays(ymd: string, n: number) {
  return utcToYmd(ymdToUtc(ymd) + n * 86_400_000);
}

/** Tanggal `ymd` ditambah n bulan; tanggal dipotong ke akhir bulan bila tidak ada (31 Jan + 1 = 28/29 Feb). */
export function addMonths(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return utcToYmd(Date.UTC(ny, nm - 1, Math.min(d, daysInMonth(ny, nm))));
}

/** Bagi `budget` ke kasbon dari yang paling lama; `max` = cicilan bulanannya, tanpa `max` sampai sisa kasbonnya. */
export function allocateKasbon(kasbons: (PayrollInput['kasbons'][number] & { max?: number })[], budget: number) {
  let left = budget;
  const out: KasbonAllocation[] = [];
  for (const k of kasbons) {
    if (left <= 0) break;
    const remaining = Math.round(k.remainingAmount);
    const amount = Math.min(Math.round(k.max ?? remaining), remaining, left);
    if (amount <= 0) continue;
    out.push({ kasbonId: k.id, amount, remainingAfter: remaining - amount, ...(k.amount != null && { loanAmount: Math.round(k.amount) }), ...(k.disbursedAt && { disbursedAt: k.disbursedAt }) });
    left -= amount;
  }
  return out;
}

/** Batasi cicilan kasbon ke `budget`; yang tidak terpotong tetap tercatat sebagai sisa kasbon. */
export function capKasbon(allocations: KasbonAllocation[], budget: number) {
  let left = budget;
  const capped: KasbonAllocation[] = [];
  for (const a of allocations) {
    const amount = Math.min(a.amount, left);
    if (amount <= 0) break;
    capped.push({ ...a, amount, ...(a.remainingAfter != null && { remainingAfter: a.remainingAfter + a.amount - amount }) });
    left -= amount;
  }
  return { allocations: capped, total: budget - left };
}

/**
 * Jendela pengajuan kasbon yang memuat `today`, atau yang berikutnya bila sudah lewat:
 * gajian terakhir + openAfter hari s.d. gajian berikutnya - closeBefore hari. paydayDay 31 = akhir bulan.
 */
export function kasbonWindow(today: string, paydayDay: number, openAfter: number, closeBefore: number) {
  const payday = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    return utcToYmd(Date.UTC(y, m - 1, Math.min(paydayDay, daysInMonth(y, m))));
  };
  const shift = (ymd: string, days: number) => utcToYmd(Date.parse(`${ymd}T00:00:00Z`) + days * 86_400_000);
  const thisMonth = payday(today.slice(0, 7));
  let last = thisMonth <= today ? thisMonth : payday(addMonths(`${today.slice(0, 7)}-01`, -1).slice(0, 7));
  for (;;) {
    const next = payday(addMonths(`${last.slice(0, 7)}-01`, 1).slice(0, 7));
    const window = { open: shift(last, openAfter), close: shift(next, -closeBefore) };
    if (today <= window.close) return window;
    last = next;
  }
}

/** Jumlah bulan penuh dari tanggal masuk sampai `asOf`. */
export function completedMonths(joinDate: string, asOf: string) {
  const [jy, jm, jd] = joinDate.split('-').map(Number);
  const [ay, am, ad] = asOf.split('-').map(Number);
  let months = (ay - jy) * 12 + (am - jm);
  if (ad < jd) months -= 1;
  return Math.max(0, months);
}

/** Tunjangan masa kerja untuk bulan kerja ke-n (n = bulan penuh + 1). */
export function tenureAllowance(rules: PayrollRules, tenureMonths: number) {
  const n = tenureMonths + 1;
  if (n <= 6) return 0;
  if (n <= 12) return rules.tenureAllowanceMonth7;
  if (n <= 18) return rules.tenureAllowanceMonth13;
  if (n <= 24) return rules.tenureAllowanceMonth19;
  return rules.tenureAllowanceMonth19 + rules.tenureAllowanceStep * Math.ceil((n - 24) / 6);
}

export function calculatePayroll(rules: PayrollRules, input: PayrollInput): PayrollResult {
  const { period } = input;
  // Masa kerja dihitung sampai akhir periode, atau sampai hari terakhir kerja bila lebih awal
  const tenureAsOf = input.endDate && input.endDate < period.end ? input.endDate : period.end;
  const tenureMonths = completedMonths(input.joinDate, tenureAsOf);
  const fullBasic = tenureMonths < rules.probationMonths ? rules.basicSalaryProbation : rules.basicSalaryRegular;
  const dailyRate = fullBasic / 30;

  // Prorata bila mulai bekerja setelah awal periode atau keluar sebelum akhir periode
  const employedFrom = input.joinDate > period.start ? input.joinDate : period.start;
  const employedTo = input.endDate && input.endDate < period.end ? input.endDate : period.end;
  const daysEmployed = employedFrom > employedTo ? 0 : daysInclusive(employedFrom, employedTo);
  const second = input.stage === 'SECOND';
  const partial = second || employedFrom !== period.start || employedTo !== period.end;
  const prorate = (monthly: number) => (partial ? Math.min(monthly, Math.round((monthly / 30) * daysEmployed)) : monthly);
  // Periode berjalan: gaji harian × hari yang sudah lewat (termasuk hari ini); selesai = digenapkan penuh.
  // Hari tanpa gaji (mangkir, izin, off lewat jatah) tetap dipotong lewat unpaidDeduction.
  const basicDays = input.today < employedTo ? (input.today < employedFrom ? 0 : daysInclusive(employedFrom, input.today)) : null;
  const basicSalary = basicDays === null ? prorate(fullBasic) : Math.min(prorate(fullBasic), Math.round(dailyRate * basicDays));

  const inEmployment = (d: string) => d >= employedFrom && d <= employedTo;
  const present = new Map(input.attendance.filter((a) => inEmployment(a.date)).map((a) => [a.date, a.lateMinutes]));
  const daysPresent = present.size;
  const lateMinutes = Array.from(present.values()).reduce((n, m) => n + Math.max(0, m), 0);

  // Hari pengajuan yang disetujui: jenis per tanggal (yang pertama menang), dan hari sakit tak dibayar (SOP-HR-006)
  const leaveOn = new Map<string, string>();
  const unpaidSick = new Set<string>();
  const approvedOff = new Set<string>();
  for (const l of input.approvedLeaves) {
    eachDate(l.start, l.end).forEach((d, i) => {
      if (!inEmployment(d)) return;
      // Off yang disetujui: hari off (bukan cuti), walau jadwalnya belum dikosongkan
      if (l.type === 'OFF') {
        approvedOff.add(d);
        return;
      }
      if (!leaveOn.has(d)) leaveOn.set(d, l.type);
      // Rawat inap: 3 hari pertama dibayar; rawat jalan dan tanpa surat: tidak dibayar. Tanpa jenis (data lama): dibayar.
      if (l.type === 'SAKIT' && (l.sickType === 'RAWAT_JALAN' || l.sickType === 'TANPA_SURAT' || (l.sickType === 'RAWAT_INAP' && i >= 3))) unpaidSick.add(d);
    });
  }
  const unpaidLeave = new Set(Array.from(leaveOn).filter(([d, t]) => UNPAID_LEAVE_TYPES.has(t) || unpaidSick.has(d)).map(([d]) => d));
  // Izin di hari yang tetap dihadiri tidak memotong gaji
  const unpaidLeaveDays = Array.from(unpaidLeave).filter((d) => !present.has(d)).length;

  // Mangkir hanya untuk hari yang sudah lewat; hari ini belum selesai
  const scheduled = new Set(input.scheduledDates.filter(inEmployment));
  const absent = new Set(Array.from(scheduled).filter((d) => d < input.today && !present.has(d) && !leaveOn.has(d) && !approvedOff.has(d)));
  const absentDays = absent.size;

  // Off = hari tidak dijadwalkan, tidak masuk, tanpa pengajuan (hanya bila ada jadwal di periode ini)
  const holidays = new Set(input.holidays ?? []);
  const dayTypeOf = (d: string) => (holidays.has(d) ? 'HOLIDAY' : [0, 6].includes(new Date(ymdToUtc(d)).getUTCDay()) ? 'WEEKEND' : 'WEEKDAY') as 'WEEKDAY' | 'WEEKEND' | 'HOLIDAY';
  const employedDates = employmentDates(employedFrom, employedTo);
  const hasRoster = scheduled.size > 0;
  const rostered = input.rosterDates ? new Set(input.rosterDates) : null;
  const offDates = hasRoster
    ? employedDates.filter((d) => (approvedOff.has(d) || (!scheduled.has(d) && (!rostered || rostered.has(d)))) && !present.has(d) && !leaveOn.has(d))
    : employedDates.filter((d) => approvedOff.has(d) && !present.has(d));
  const weekendOffDays = offDates.filter((d) => dayTypeOf(d) === 'WEEKEND').length;
  const holidayOffDays = offDates.filter((d) => dayTypeOf(d) === 'HOLIDAY').length;
  const offExcessDays = Math.max(0, offDates.length - rules.offQuota);
  const isLeader = !!input.isLeader;
  const offFine = Math.round(
    weekendOffDays * rules.weekendOffFine +
      holidayOffDays * rules.holidayOffFine +
      offExcessDays * (isLeader ? rules.excessOffFineLeader : rules.excessOffFineStaff),
  );
  // Tunjangan kehadiran: jatah off yang tidak diambil; semua hari tidak masuk memakai jatah. Hanya satu periode penuh.
  const leaveNotPresent = Array.from(leaveOn.keys()).filter((d) => !present.has(d)).length;
  const unusedOff = hasRoster && !partial ? Math.max(0, rules.offQuota - offDates.length - leaveNotPresent - absentDays) : 0;
  const attendanceAllowance = Math.round(unusedOff * rules.attendanceAllowancePerDay);

  const missed: PayrollBreakdown['days'] = [
    ...offDates.map((d) => ({ date: d, kind: 'OFF' as MissedKind })),
    ...Array.from(leaveOn).filter(([d]) => !present.has(d)).map(([d, t]) => ({ date: d, kind: t as MissedKind })),
    ...Array.from(absent).map((d) => ({ date: d, kind: 'MANGKIR' as MissedKind })),
  ]
    .map((x) => ({ ...x, dayType: dayTypeOf(x.date), unpaid: x.kind === 'MANGKIR' || unpaidLeave.has(x.date) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const lateList = input.attendance
    .filter((a) => inEmployment(a.date) && a.lateMinutes > 0)
    .map((a) => ({ date: a.date, clockIn: a.clockIn ?? null, minutes: a.lateMinutes }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Uang makan hanya untuk hari masuk tepat waktu (telat 1 menit = tidak dapat); Supervisor/Asisten tetap dapat
  const mealDays = input.exemptLatePenalty ? daysPresent : Math.max(0, daysPresent - new Set(lateList.map((l) => l.date)).size);
  const mealAllowance = Math.round(rules.mealAllowancePerDay * mealDays);
  const overtimePay = Math.min(Math.round(rules.overtimeMaxPerPeriod), Math.round(rules.overtimePerDay * daysPresent));
  // Lembur akhir pekan & libur nasional: diserahkan tunai di hari itu, tidak masuk gaji bersih
  const cashOvertimeDays = Array.from(present.keys()).filter((d) => dayTypeOf(d) !== 'WEEKDAY').length;
  const cashOvertime = Math.round(rules.cashOvertimePerHour * rules.cashOvertimeHours * cashOvertimeDays);
  // Tunjangan masa kerja ikut prorata hanya untuk yang keluar di tengah periode (karyawan baru belum mendapatkannya)
  const fullTenure = Math.round(tenureAllowance(rules, tenureMonths));
  const tenure = employedTo !== period.end ? prorate(fullTenure) : daysEmployed > 0 ? fullTenure : 0;
  // Tunjangan keluarga: berstatus Menikah dan bukan gajian pertama (sudah bekerja sebelum periode ini mulai)
  const fullFamily = input.maritalStatus === MARRIED && input.joinDate < period.start ? Math.round(rules.familyAllowance) : 0;
  const family = second || employedTo !== period.end ? prorate(fullFamily) : daysEmployed > 0 ? fullFamily : 0;
  const familyZeroNote = family
    ? null
    : !input.maritalStatus
      ? 'Status perkawinan belum diisi di data karyawan'
      : input.maritalStatus !== MARRIED
        ? `Untuk karyawan berstatus Menikah (tercatat: ${input.maritalStatus})`
        : input.joinDate >= period.start
          ? 'Mulai diberikan di gajian kedua'
          : !rules.familyAllowance
            ? 'Tarif tunjangan keluarga cabang ini Rp 0'
            : null;
  const unpaidDeduction = Math.min(basicSalary, Math.round(dailyRate * (unpaidLeaveDays + absentDays + offExcessDays)));
  // Telat masuk cukup tidak dapat uang makan hari itu, tanpa denda lain (keputusan pemilik 16 Desember 2026,
  // agar tidak dua kali). latePenaltyPerMinute tidak dipakai lagi; field hasil tetap ada untuk slip lama.
  const latePenalty = 0;
  const breakLate = breakLateCharges((input.breakLate ?? []).filter((b) => inEmployment(b.date)), rules);
  const breakLateMinutes = breakLate.reduce((n, b) => n + b.minutes, 0);
  const breakLateCharged = breakLate.reduce((n, b) => n + b.charged, 0);
  const breakLatePenalty = Math.round(breakLateCharged * rules.breakLatePenaltyPerMinute);

  // KPI periode ini (lihat docs/payroll-rules.md, bagian KPI)
  const onTimeDays = Array.from(present.keys()).filter((d) => !input.attendance.find((a) => a.date === d)?.late).length;
  const breakDays = (input.breakDays ?? []).filter((b) => inEmployment(b.date));
  const kpiParts = {
    disciplineIn: pct(onTimeDays, daysPresent + absentDays),
    disciplineBreak: pct(breakDays.filter((b) => !b.overLimit).length, breakDays.length),
    attitude: input.surveyAverage != null ? round1(input.surveyAverage * 20) : null,
    kasbon: input.kasbons.some((k) => k.remainingAmount > 0) ? 0 : 100,
  };
  const score = kpiScore(kpiParts);
  const complete = kpiParts.disciplineIn !== null && kpiParts.attitude !== null;
  let crew: CrewKpiResult | null = null;
  if (input.crewKpi) {
    const { parts, weights, pays } = input.crewKpi;
    const okBreaks = breakDays.filter((b) => !b.overLimit).length;
    const all: Record<CrewKpiKey, CrewPart> = {
      ...parts,
      disciplineIn: { value: kpiParts.disciplineIn, detail: kpiParts.disciplineIn === null ? 'Belum ada hari kerja' : `${onTimeDays} dari ${daysPresent + absentDays} hari kerja tepat waktu` },
      disciplineBreak: { value: kpiParts.disciplineBreak, detail: breakDays.length ? `${okBreaks} dari ${breakDays.length} hari istirahat sesuai batas` : 'Belum ada istirahat tercatat' },
    };
    const s = crewScore(all, weights);
    crew = { ...s, grade: s.complete ? kpiGrade(s.score) : null, pays, parts: CREW_KPI_KEYS.map((key) => ({ key, weight: weights[key], ...all[key] })) };
  }
  const kpi: KpiResult = {
    ...kpiParts,
    ...(crew?.pays ? { score: crew.score, grade: crew.grade, complete: crew.complete } : { score, grade: complete ? kpiGrade(score) : null, complete }),
    crew,
  };
  const kpiIncentive = kpi.grade === 'A' && !input.isHead ? Math.round(rules.kpiIncentiveGradeA) : 0;
  const head = input.headScore;
  const headIncentive = head?.grade === 'A' ? Math.round(rules.headIncentiveGradeA) : 0;
  const headNote = head
    ? `Scorecard Kepala Cabang ${head.label}: ${head.score ?? '-'}, ${head.grade ? `nilai ${head.grade}` : 'data belum lengkap'}${head.grade === 'A' ? '' : '. Diberikan untuk nilai A'}`
    : input.isHead
      ? `Scorecard Kepala Cabang ${input.headMonth ?? 'bulan lalu'} belum final`
      : null;

  const gross = basicSalary + mealAllowance + tenure + family + attendanceAllowance + overtimePay + kpiIncentive + headIncentive;
  const beforeKasbon = Math.max(0, gross - unpaidDeduction - latePenalty - offFine - breakLatePenalty);

  // Cicilan kasbon: maks persentase gaji pokok dan tidak membuat gaji minus
  const kasbonAllocations = allocateKasbon(
    input.kasbons.map((k) => ({ ...k, max: k.monthlyDeduction })),
    Math.min(Math.round((fullBasic * rules.kasbonMaxPercent) / 100), beforeKasbon),
  );
  const kasbonDeduction = kasbonAllocations.reduce((n, a) => n + a.amount, 0);

  return {
    tenureMonths,
    daysEmployed,
    daysPresent,
    unpaidLeaveDays,
    absentDays,
    lateMinutes,
    basicSalary,
    mealAllowance,
    tenureAllowance: tenure,
    familyAllowance: family,
    attendanceAllowance,
    overtimePay,
    cashOvertime,
    unpaidDeduction,
    offFine,
    offExcessDays,
    breakLateMinutes,
    breakLateCharged,
    breakLatePenalty,
    breakdown: {
      hasRoster,
      offQuota: rules.offQuota,
      offTaken: offDates.length,
      weekendOffDays,
      holidayOffDays,
      offExcessDays,
      unusedOff,
      isLeader,
      days: missed,
      late: lateList,
      breakLate,
      dailyRate: Math.round(dailyRate),
      basicDays,
      mealDays,
      ...(input.stage && { stage: input.stage }),
      ...(cashOvertime > 0 && { cashOvertimeDays, cashOvertimeHours: rules.cashOvertimeHours }),
      presentDates: Array.from(present.keys()).sort(),
      familyZeroNote,
      ...(headNote && { headNote }),
    },
    latePenalty,
    kasbonDeduction,
    kasbonAllocations,
    kpi,
    kpiIncentive,
    headIncentive,
    netSalary: beforeKasbon - kasbonDeduction,
  };
}
