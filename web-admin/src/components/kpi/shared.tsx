'use client';

/** Tipe dan tampilan bersama modul KPI 2027 (skala 0-100). */

export type Grade = 'A' | 'B' | 'C' | 'D';
export type SheetStatus = 'DRAFT' | 'LOCKED' | 'FINAL';

export interface KpiRow {
  indicatorId: string; code: string | null; area: string; name: string; definition: string; pic: string;
  unit: 'RP' | 'PERCENT' | 'NUMBER'; direction: 'HIGHER' | 'LOWER'; weight: number; source: 'MANUAL' | 'MRIS' | 'AUTO';
  autoKey: string | null; tolerance: number | null; target: number | null; actual: number | null; score: number | null; weighted: number | null;
}

export interface KpiSheet {
  scorecard: string; scopeId: string; scopeName: string; year: number; month: number; status: SheetStatus;
  lockedByName: string | null; lockedAt: string | null; validatedByName: string | null; validatedAt: string | null;
  manager: string | null; rows: KpiRow[]; score: number | null; grade: Grade | null; filledWeight: number; missing: number;
  can: { fill: boolean; lock: boolean; validate: boolean; unlock: boolean };
}

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const ORG_SCORECARDS = [
  { id: 'CORPORATE', label: 'Perusahaan' }, { id: 'HR', label: 'HR' }, { id: 'FINANCE', label: 'Finance' },
  { id: 'OPERATIONS', label: 'Operasional' }, { id: 'PURCHASING', label: 'Purchasing' }, { id: 'MARKETING', label: 'Marketing' },
];
export const AUTO_LABEL: Record<string, string> = {
  LABOR_COST: 'Penggajian ÷ omzet', INSPECTION_SCORE: 'Skor Sidak SPV', AUDIT_COMPLETION: 'Sidak selesai ÷ terjadwal',
  DISCIPLINE: 'Presensi kru', TRAINING: 'Pelatihan', DAILY_REPORT: 'Laporan harian', OUTLET_COUNT: 'Cabang aktif',
  TURNOVER: 'Karyawan keluar', KPI_REVIEW: 'Scorecard final',
};

const GRADE_CLS: Record<Grade, string> = {
  A: 'border-emerald-200 bg-emerald-50 text-emerald-800', B: 'border-sky-200 bg-sky-50 text-sky-800',
  C: 'border-amber-200 bg-amber-50 text-amber-800', D: 'border-rose-200 bg-rose-50 text-rose-800',
};

export function GradeBadge({ grade }: { grade: Grade | null }) {
  if (!grade) return null;
  return <span className={`inline-flex min-w-7 justify-center rounded border px-1.5 text-xs font-semibold leading-5 ${GRADE_CLS[grade]}`}>{grade}</span>;
}

const dec1 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmtScore = (v: number | null) => (v === null ? '–' : dec1.format(v));

export function ScoreText({ v, className = '' }: { v: number | null; className?: string }) {
  if (v === null) return <span className={`text-slate-400 ${className}`}>–</span>;
  const tone = v >= 90 ? 'text-slate-900' : v >= 70 ? 'text-amber-700' : 'text-rose-700';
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
  if (row.source === 'AUTO') return <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600" title={AUTO_LABEL[row.autoKey ?? ''] ?? ''}>Otomatis HRIS</span>;
  if (row.source === 'MRIS') return <span className="whitespace-nowrap rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">Manual · nanti dari MRIS</span>;
  return <span className="whitespace-nowrap rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700">Manual</span>;
}

export function MonthPicker({ year, month, onChange }: { year: number; month: number; onChange: (y: number, m: number) => void }) {
  const now = new Date().getFullYear();
  return (
    <div className="flex items-center gap-2">
      <select aria-label="Bulan" value={month} onChange={(e) => onChange(year, Number(e.target.value))} className="input w-auto">
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <select aria-label="Tahun" value={year} onChange={(e) => onChange(Number(e.target.value), month)} className="input w-auto">
        {[now - 1, now, now + 1].map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );
}

export const SCALE_NOTE = 'Skala 0–100 · A ≥90 · B ≥80 · C ≥70 · D di bawahnya';

export function useMonth() {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}
