/**
 * Gaji staf cabang Kantor (fungsi murni). Komponen diisi manual HR; yang dihitung hanya hari alpa:
 * hari kerja (bukan Minggu, bukan tanggal merah keagamaan, dalam masa kerja, sudah lewat) tanpa absen
 * masuk dan tanpa cuti/izin/sakit yang disetujui.
 */
import { PayrollPeriod } from './payroll.calculator';

export interface OfficeManual {
  basicSalary: number;
  tenureAllowance: number;
  transportAllowance: number;
  bonusIncentive: number;
  kasbonDeduction: number;
}

export const OFFICE_MANUAL_KEYS: (keyof OfficeManual)[] = ['basicSalary', 'tenureAllowance', 'transportAllowance', 'bonusIncentive', 'kasbonDeduction'];

export interface OfficeInput {
  period: PayrollPeriod;
  joinDate: string;
  endDate: string | null;
  religiousHolidays: string[];
  presentDates: string[];
  excusedDates: string[];
  manual: OfficeManual;
  absentFine: number;
  today: string;
  /** Sebelum tanggal ini hanya isian manual HR yang berlaku (HADIR/TELAT hadir, ALPA alpa, lainnya tidak dihitung). */
  autoStart?: string | null;
  /** Masuk setiap hari seperti resto (libur hanya lewat off yang disetujui). */
  everyDay?: boolean;
  manualDays?: { date: string; kind: string }[];
}

export interface OfficeResult extends OfficeManual {
  workDays: number;
  daysPresent: number;
  absentDays: number;
  /** Untuk kalender slip */
  presentDates: string[];
  absentDates: string[];
  officeAbsentDeduction: number;
  netSalary: number;
}

const DAY = 86_400_000;
const toUtc = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const toYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Off yang disetujui tetapi melewati jatah periode (urut tanggal; off yang tetap masuk kerja tidak memakai jatah). */
export function offBeyondQuota(offDates: string[], presentDates: string[], quota: number): string[] {
  const present = new Set(presentDates);
  return Array.from(new Set(offDates)).filter((d) => !present.has(d)).sort().slice(quota);
}

/** Tanggal kerja staf Kantor dalam periode (dibatasi tanggal masuk dan hari terakhir kerja). */
export function officeWorkDays(period: PayrollPeriod, joinDate: string, endDate: string | null, religiousHolidays: string[], everyDay = false): string[] {
  const off = new Set(religiousHolidays);
  const from = joinDate > period.start ? joinDate : period.start;
  const to = endDate && endDate < period.end ? endDate : period.end;
  const days: string[] = [];
  for (let t = toUtc(from); t <= toUtc(to); t += DAY) {
    const d = toYmd(t);
    if (everyDay || (new Date(t).getUTCDay() !== 0 && !off.has(d))) days.push(d);
  }
  return days;
}

/** Gaji bersih kantor = pokok + masa kerja + transport + insentif − kasbon − potongan alpa (min 0). */
export function officeNet(m: OfficeManual, officeAbsentDeduction: number) {
  return Math.max(0, m.basicSalary + m.tenureAllowance + m.transportAllowance + m.bonusIncentive - m.kasbonDeduction - officeAbsentDeduction);
}

export function calculateOfficePayroll(input: OfficeInput): OfficeResult {
  const work = officeWorkDays(input.period, input.joinDate, input.endDate, input.religiousHolidays, input.everyDay);
  const start = input.autoStart ?? null;
  const manual = new Map((input.manualDays ?? []).map((m) => [m.date, m.kind]));
  const before = (d: string) => !!start && d < start;
  const present = new Set(input.presentDates.filter((d) => !before(d)));
  for (const [d, k] of manual) if (before(d) && (k === 'HADIR' || k === 'TELAT')) present.add(d);
  const excused = new Set(input.excusedDates);
  const passed = work.filter((d) => d <= input.today);
  const presentDates = passed.filter((d) => present.has(d));
  const absentDates = passed.filter((d) => !present.has(d) && !excused.has(d) && (!before(d) || manual.get(d) === 'ALPA'));
  const daysPresent = presentDates.length;
  const absentDays = absentDates.length;
  const officeAbsentDeduction = absentDays * input.absentFine;
  return {
    ...input.manual,
    workDays: work.length,
    daysPresent,
    absentDays,
    presentDates,
    absentDates,
    officeAbsentDeduction,
    netSalary: officeNet(input.manual, officeAbsentDeduction),
  };
}
