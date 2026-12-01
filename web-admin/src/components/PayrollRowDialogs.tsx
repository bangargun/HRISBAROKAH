'use client';

import React, { useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';

/** Satu baris gaji karyawan seperti dikirim GET /payroll. */
export interface PayrollRow {
  id: string;
  status: 'DRAFT' | 'FINALIZED';
  isPaid: boolean;
  paidAt: string | null;
  finalizedAt: string | null;
  updatedAt: string;
  periodStart: string;
  periodEnd: string;
  tenureMonths: number;
  daysEmployed: number;
  daysPresent: number;
  unpaidLeaveDays: number;
  absentDays: number;
  lateMinutes: number;
  basicSalary: string;
  mealAllowance: string;
  tenureAllowance: string;
  familyAllowance: string;
  bonusIncentive: string;
  overtimePay: string;
  serviceCharge: string;
  otherEarning: string;
  kpiScore: number | null;
  kpiGrade: string | null;
  unpaidDeduction: string;
  latePenalty: string;
  kasbonDeduction: string;
  sanctionDeduction: string;
  bpjsKesehatan: string;
  bpjsKetenagakerjaan: string;
  otherDeduction: string;
  adjustmentNote: string | null;
  netSalary: string;
  employee: { id: string; nik: string; fullName: string; position: { title: string } };
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const rp = (v: string | number) => rupiah.format(Number(v));
const fmtDate = (iso: string) => dateFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));

const EARNINGS: [keyof PayrollRow, string][] = [
  ['basicSalary', 'Gaji pokok'],
  ['mealAllowance', 'Uang makan'],
  ['tenureAllowance', 'Tunjangan masa kerja'],
  ['familyAllowance', 'Tunjangan keluarga'],
  ['bonusIncentive', 'Insentif KPI'],
  ['overtimePay', 'Lembur'],
  ['serviceCharge', 'Service charge'],
  ['otherEarning', 'Bonus lain'],
];
const DEDUCTIONS: [keyof PayrollRow, string][] = [
  ['unpaidDeduction', 'Izin & mangkir'],
  ['latePenalty', 'Terlambat'],
  ['kasbonDeduction', 'Cicilan kasbon'],
  ['sanctionDeduction', 'Denda / sanksi'],
  ['bpjsKesehatan', 'BPJS Kesehatan'],
  ['bpjsKetenagakerjaan', 'BPJS Ketenagakerjaan'],
  ['otherDeduction', 'Potongan lain'],
];

/** Pendapatan dan potongan satu baris (sama dengan payrollTotals di backend). */
export function rowTotals(r: PayrollRow) {
  const gross = EARNINGS.reduce((n, [k]) => n + Number(r[k]), 0);
  const deductions = DEDUCTIONS.filter(([k]) => k !== 'kasbonDeduction').reduce((n, [k]) => n + Number(r[k]), 0);
  return { gross, deductions, kasbon: Number(r.kasbonDeduction), net: Number(r.netSalary) };
}

/** Baris yang punya penyesuaian manual HR. */
export function hasAdjustment(r: PayrollRow) {
  return Boolean(r.adjustmentNote) || ADJUSTABLE.some((a) => Number(r[a.key]));
}

/** Slip gaji lengkap satu karyawan, bisa dicetak / disimpan PDF lewat browser. */
export function PayslipDialog({ row, outletName, onClose }: { row: PayrollRow; outletName: string; onClose: () => void }) {
  const t = rowTotals(row);
  const line = (label: string, value: string, minus = false) => (
    <div key={label} className="flex justify-between gap-4 py-1">
      <span className="text-slate-700">{label}</span>
      <span className={`tabular-nums ${minus ? 'text-rose-700' : 'text-slate-900'}`}>{minus ? `−${rp(value)}` : rp(value)}</span>
    </div>
  );
  return (
    <Dialog title={`Slip gaji ${row.employee.fullName}`} onClose={onClose}>
      <div className="print-area space-y-3 text-sm">
        <div>
          <p className="font-semibold text-slate-900">Barokah Grup · {outletName}</p>
          <p className="text-slate-600">
            {row.employee.fullName} · NIK {row.employee.nik} · {row.employee.position.title}
          </p>
          <p className="text-slate-600">
            Periode {fmtDate(row.periodStart)} – {fmtDate(row.periodEnd)} ·{' '}
            {row.status === 'DRAFT' ? 'Draf' : row.isPaid ? 'Final, sudah dibayar' : 'Final'}
          </p>
        </div>
        <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Bulan kerja ke-{row.tenureMonths + 1} · hadir {row.daysPresent} hari · izin {row.unpaidLeaveDays} · mangkir{' '}
          {row.absentDays} · terlambat {row.lateMinutes} menit
          {row.kpiScore !== null && ` · KPI ${row.kpiScore}${row.kpiGrade ? ` (${row.kpiGrade})` : ', belum lengkap'}`}
        </p>
        <div>
          <p className="font-semibold text-slate-900">Pendapatan</p>
          {EARNINGS.filter(([k]) => k === 'basicSalary' || Number(row[k])).map(([k, label]) => line(label, String(row[k])))}
          <div className="flex justify-between border-t border-slate-100 pt-1 font-medium">
            <span>Total pendapatan</span>
            <span className="tabular-nums">{rp(t.gross)}</span>
          </div>
        </div>
        {DEDUCTIONS.some(([k]) => Number(row[k])) && (
          <div>
            <p className="font-semibold text-slate-900">Potongan</p>
            {DEDUCTIONS.filter(([k]) => Number(row[k])).map(([k, label]) => line(label, String(row[k]), true))}
          </div>
        )}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold text-slate-900">
          <span>Gaji bersih</span>
          <span className="tabular-nums">{rp(row.netSalary)}</span>
        </div>
        {row.adjustmentNote && <p className="text-xs text-slate-600">Catatan: {row.adjustmentNote}</p>}
      </div>
      <div className="no-print flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Tutup
        </button>
        <button type="button" onClick={() => window.print()} className="btn btn-primary px-4">
          <Printer className="h-4 w-4" aria-hidden /> Cetak
        </button>
      </div>
    </Dialog>
  );
}

const ADJUSTABLE: { key: keyof PayrollRow; label: string; minus?: boolean }[] = [
  { key: 'overtimePay', label: 'Lembur' },
  { key: 'serviceCharge', label: 'Service charge' },
  { key: 'otherEarning', label: 'Bonus lain' },
  { key: 'sanctionDeduction', label: 'Denda / sanksi', minus: true },
  { key: 'bpjsKesehatan', label: 'BPJS Kesehatan', minus: true },
  { key: 'bpjsKetenagakerjaan', label: 'BPJS Ketenagakerjaan', minus: true },
  { key: 'otherDeduction', label: 'Potongan lain', minus: true },
];

/** Ubah penyesuaian manual satu draf gaji. Mengembalikan daftar gaji terbaru lewat onSaved. */
export function AdjustDialog<T>({ row, onClose, onSaved }: { row: PayrollRow; onClose: () => void; onSaved: (list: T) => void }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(ADJUSTABLE.map((a) => [a.key, String(Number(row[a.key]))])),
  );
  const [note, setNote] = useState(row.adjustmentNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = (k: string) => Math.max(0, Number(values[k]) || 0);
  const oldManual = ADJUSTABLE.reduce((n, a) => n + (a.minus ? -1 : 1) * Number(row[a.key]), 0);
  const newManual = ADJUSTABLE.reduce((n, a) => n + (a.minus ? -1 : 1) * amount(a.key), 0);
  const net = Number(row.netSalary) - oldManual + newManual;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...Object.fromEntries(ADJUSTABLE.map((a) => [a.key, amount(a.key)])), adjustmentNote: note.trim() || null };
      onSaved(await apiFetch<T>(`/payroll/${row.id}/adjustments`, { method: 'PUT', body: JSON.stringify(body) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const field = (a: (typeof ADJUSTABLE)[number]) => (
    <label key={a.key} className="block">
      <span className="text-slate-700">{a.label}</span>
      <div className="relative mt-1">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">Rp</span>
        <input
          type="number"
          min={0}
          step={1000}
          inputMode="numeric"
          aria-label={a.label}
          value={values[a.key]}
          onChange={(e) => setValues({ ...values, [a.key]: e.target.value })}
          className="input pl-9 tabular-nums"
        />
      </div>
    </label>
  );

  return (
    <Dialog title={`Ubah gaji ${row.employee.fullName}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4 text-sm">
        <p className="text-slate-600">
          Gaji pokok, uang makan, tunjangan, KPI, izin, terlambat dan kasbon dihitung otomatis dari data. Isian di sini tetap
          tersimpan saat gaji dihitung ulang.
        </p>
        <fieldset>
          <legend className="font-semibold text-slate-900">Tambahan pendapatan</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">{ADJUSTABLE.filter((a) => !a.minus).map(field)}</div>
        </fieldset>
        <fieldset>
          <legend className="font-semibold text-slate-900">Potongan</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">{ADJUSTABLE.filter((a) => a.minus).map(field)}</div>
        </fieldset>
        <label className="block">
          <span className="text-slate-700">Catatan</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Misalnya: lembur 17 Agustus 6 jam"
            className="input mt-1"
          />
          <span className="text-xs text-slate-500">Wajib diisi bila ada penyesuaian; tampil di slip gaji.</span>
        </label>
        <p className="flex justify-between rounded-md bg-slate-50 px-3 py-2">
          <span className="text-slate-700">Gaji bersih menjadi</span>
          <span className={`font-semibold tabular-nums ${net < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{rp(net)}</span>
        </p>
        {error && (
          <p role="alert" className="alert-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">
            Batal
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary px-4">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
          </button>
        </div>
      </form>
    </Dialog>
  );
}
