'use client';

/** Tipe dan tampilan bersama modul KPI 2027 (skala 0-100). */

export type Grade = 'A' | 'B' | 'C' | 'D';
export type SheetStatus = 'DRAFT' | 'LOCKED' | 'FINAL';

export interface KpiRow {
  indicatorId: string; code: string | null; area: string; name: string; definition: string; pic: string;
  unit: 'RP' | 'PERCENT' | 'NUMBER'; direction: 'HIGHER' | 'LOWER'; weight: number; source: 'MANUAL' | 'MRIS' | 'AUTO';
  autoKey: string | null; tolerance: number | null; target: number | null; actual: number | null; score: number | null; weighted: number | null;
  targetNow?: number | null; note?: string | null;
}

export interface KpiSheet {
  scorecard: string; scopeId: string; scopeName: string; year: number; month: number; status: SheetStatus;
  lockedByName: string | null; lockedAt: string | null; validatedByName: string | null; validatedAt: string | null;
  manager: string | null; rows: KpiRow[]; score: number | null; grade: Grade | null; filledWeight: number; missing: number;
  can: { fill: boolean; lock: boolean; validate: boolean; unlock: boolean };
  personal?: { employeeId: string; fullName: string; period: { start: string; end: string }; disciplineIn: number | null; disciplineBreak: number | null; attitude: number | null; kasbonRemaining: number }[];
}

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const ORG_SCORECARDS = [
  { id: 'CORPORATE', label: 'Perusahaan' }, { id: 'HR', label: 'HR' }, { id: 'FINANCE', label: 'Finance' },
  { id: 'OPERATIONS', label: 'Operasional' }, { id: 'PURCHASING', label: 'Purchasing' }, { id: 'MARKETING', label: 'Marketing' },
];
/** Sama dengan MIN_FILLED di backend: bobot terisi minimal untuk nilai huruf Kepala Cabang. */
export const MIN_FILLED = 70;
export const INCOMPLETE = <span className="whitespace-nowrap rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-800">Belum lengkap</span>;
export const AUTO_LABEL: Record<string, string> = {
  OMZET: 'Omzet dari MRIS',   LABOR_COST: 'Penggajian ÷ omzet', INSPECTION_SCORE: 'Skor Sidak SPV', AUDIT_COMPLETION: 'Sidak selesai ÷ terjadwal',
  DISCIPLINE: 'Presensi kru', TRAINING: 'Pelatihan', DAILY_REPORT: 'Laporan harian', OUTLET_COUNT: 'Cabang aktif',
  TURNOVER: 'Karyawan keluar', KPI_REVIEW: 'Scorecard final', HEAD_TASKS: 'Tugas berfoto dinilai SPV',
};

const GRADE_CLS: Record<Grade, string> = {
  A: 'bg-emerald-100 text-emerald-900', B: 'bg-blue-100 text-blue-900', C: 'bg-orange-100 text-orange-900', D: 'bg-rose-700 text-white',
};

export function GradeBadge({ grade }: { grade: Grade | null }) {
  if (!grade) return null;
  return <span className={`inline-flex min-w-7 justify-center rounded px-1.5 py-0.5 text-xs font-semibold ${GRADE_CLS[grade]}`}>{grade}</span>;
}

/** Kepala tabel dan sel lebar bersusunan Gaji/Cabang; di HP sel lebar disembunyikan. */
export const HEAD_ROW = 'border-b-2 border-ink text-xs text-slate-700';
export const CELL = 'hidden px-2 py-3 md:table-cell xl:px-3';
/** Tabel isian: di HP tiap sel jadi baris sendiri dengan labelnya, jadi isian tidak ditulis dua kali. */
export const FORM_ROW = 'block py-3 align-top md:table-row md:py-0';
export const FORM_CELL = 'flex items-center justify-between gap-4 px-4 py-1 md:table-cell md:px-2 md:py-3 xl:px-3';
export const CellLabel = ({ children }: { children: React.ReactNode }) => <span className="shrink-0 text-xs text-slate-600 md:hidden">{children}</span>;

const dec1 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmtScore = (v: number | null) => (v === null ? '–' : dec1.format(v));

export function ScoreText({ v, className = '' }: { v: number | null; className?: string }) {
  if (v === null) return <span className={`text-slate-500 ${className}`}>–</span>;
  const tone = v >= 90 ? 'text-slate-900' : v >= 70 ? 'text-amber-800' : 'text-rose-700';
  return <span className={`font-semibold tabular-nums ${tone} ${className}`}>{fmtScore(v)}</span>;
}

const num = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export function fmtValue(v: number | null, unit: KpiRow['unit']) {
  if (v === null) return '';
  return unit === 'RP' ? `Rp ${num.format(v)}` : unit === 'PERCENT' ? `${num.format(v)}%` : num.format(v);
}

/** Angka ketikan gaya Indonesia: "250.000.000", "16,4", "Rp 1.950.000", "95%". Kosong = null, salah = NaN. */
export function parseValue(text: string): number | null {
  const t = text.replace(/rp|%|\s/gi, '');
  if (!t) return null;
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}

export function SourceBadge({ row }: { row: Pick<KpiRow, 'source' | 'autoKey'> }) {
  if (row.source === 'AUTO') return <span className="whitespace-nowrap rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-800" title={AUTO_LABEL[row.autoKey ?? ''] ?? ''}>{row.autoKey === 'OMZET' ? 'Otomatis MRIS' : row.autoKey === 'LABOR_COST' ? 'Otomatis HRIS + MRIS' : 'Otomatis HRIS'}</span>;
  if (row.source === 'MRIS') return <span className="whitespace-nowrap rounded bg-violet-100 px-1.5 py-0.5 text-xs font-medium text-violet-900">Manual · nanti dari MRIS</span>;
  return <span className="whitespace-nowrap rounded bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-900">Manual</span>;
}

export function MonthPicker({ year, month, onChange }: { year: number; month: number; onChange: (y: number, m: number) => void }) {
  const now = new Date().getFullYear();
  return (
    <div className="flex w-full gap-2 sm:w-auto">
      <select aria-label="Bulan" value={month} onChange={(e) => onChange(year, Number(e.target.value))} className="input flex-1 font-medium sm:w-40">
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <select aria-label="Tahun" value={year} onChange={(e) => onChange(Number(e.target.value), month)} className="input w-auto font-medium">
        {[now - 1, now, now + 1].map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );
}

export const SCALE_NOTE = 'Skala 0–100. A mulai 90, B mulai 80, C mulai 70, D di bawahnya.';

export function useMonth() {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}
