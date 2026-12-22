'use client';

import React, { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';

type MissedKind = 'OFF' | 'SAKIT' | 'IZIN' | 'CUTI_TAHUNAN' | 'CUTI_KHUSUS' | 'MANGKIR';

/** Rincian off / tidak masuk dan terlambat yang disimpan saat gaji dihitung. */
export interface PayrollBreakdown {
  hasRoster: boolean;
  offQuota: number;
  offTaken: number;
  weekendOffDays: number;
  holidayOffDays: number;
  offExcessDays: number;
  unusedOff: number;
  isLeader: boolean;
  days: { date: string; kind: MissedKind; dayType: 'WEEKDAY' | 'WEEKEND' | 'HOLIDAY'; unpaid: boolean }[];
  late: { date: string; clockIn: string | null; minutes: number }[];
  breakLate?: { date: string; minutes: number; tolerated: number; charged: number }[];
  /** Gaji harian dan hari berjalan (null = periode selesai, gaji pokok digenapkan); hari dapat uang makan */
  dailyRate?: number;
  basicDays?: number | null;
  mealDays?: number;
}

/** Satu baris gaji karyawan seperti dikirim GET /payroll. */
export interface PayrollRow {
  id: string;
  outletId: string;
  status: 'DRAFT' | 'FINALIZED';
  isPaid: boolean;
  paidAt: string | null;
  finalizedAt: string | null;
  updatedAt: string;
  periodYear: number;
  periodMonth: number;
  periodStart: string;
  periodEnd: string;
  tenureMonths: number;
  daysEmployed: number;
  daysPresent: number;
  unpaidLeaveDays: number;
  absentDays: number;
  lateMinutes: number;
  offExcessDays: number;
  breakLateMinutes: number;
  breakLateCharged: number;
  breakLatePenalty: string;
  basicSalary: string;
  mealAllowance: string;
  tenureAllowance: string;
  familyAllowance: string;
  attendanceAllowance: string;
  bonusIncentive: string;
  overtimePay: string;
  serviceCharge: string;
  otherEarning: string;
  kpiScore: number | null;
  kpiGrade: string | null;
  unpaidDeduction: string;
  latePenalty: string;
  offFine: string;
  kasbonDeduction: string;
  sanctionDeduction: string;
  sopFineDeduction: string;
  sopFines: { code: string; qty: number; amount: number }[];
  bpjsKesehatan: string;
  bpjsKetenagakerjaan: string;
  otherDeduction: string;
  stockFineDeduction: string;
  kasbonAllocations: { kasbonId: string; amount: number; loanAmount?: number; disbursedAt?: string | null }[] | null;
  monthlyBonus: string;
  dailyBonus: string;
  adjustmentNote: string | null;
  breakdown: PayrollBreakdown | null;
  netSalary: string;
  /** Baris staf cabang Kantor: komponen diisi manual, potongan alpa saja */
  isOffice: boolean;
  transportAllowance: string;
  officeAbsentDeduction: string;
  employee: { id: string; userId?: string; nik: string; fullName: string; joinDate?: string; position: { title: string } };
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const rp = (v: string | number) => rupiah.format(Number(v));
const fmtDate = (iso: string) => dateFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));
const fmtDay = (ymd: string) => dayFmt.format(new Date(`${ymd}T00:00:00Z`));

/** Denda SOP yang dipilih HR; nominal dari Aturan Gaji (sama dengan SOP_FINES di backend). */
export const SOP_FINES = [
  { code: 'SHORT_NOTICE', label: 'Pengajuan off mendadak (< H-3)', rule: 'fineShortNotice' },
  { code: 'SICK_NO_LETTER', label: 'Sakit di weekend/libur nasional tanpa surat dokter', rule: 'fineSickNoLetter' },
  { code: 'HALF_DAY', label: 'Masuk 25–50% jam kerja di weekend/libur nasional', rule: 'fineHalfDay' },
  { code: 'QUARTER_DAY', label: 'Masuk < 25% jam kerja di weekend/libur nasional', rule: 'fineQuarterDay' },
] as const;

const KIND_LABEL: Record<MissedKind, string> = {
  OFF: 'Off',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI_TAHUNAN: 'Cuti tahunan',
  CUTI_KHUSUS: 'Cuti khusus',
  MANGKIR: 'Mangkir',
};

export const EARNINGS: [keyof PayrollRow, string][] = [
  ['basicSalary', 'Gaji pokok'],
  ['mealAllowance', 'Uang makan'],
  ['tenureAllowance', 'Tunjangan masa kerja'],
  ['transportAllowance', 'Tunjangan transportasi'],
  ['familyAllowance', 'Tunjangan keluarga'],
  ['attendanceAllowance', 'Tunjangan full hadir'],
  ['bonusIncentive', 'Tunjangan prestasi (KPI)'],
  ['overtimePay', 'Lembur'],
  ['serviceCharge', 'Service charge'],
  ['otherEarning', 'Bonus lain'],
];
export const DEDUCTIONS: [keyof PayrollRow, string][] = [
  ['unpaidDeduction', 'Hari tanpa gaji'],
  ['latePenalty', 'Terlambat masuk'],
  ['breakLatePenalty', 'Terlambat istirahat'],
  ['offFine', 'Denda off'],
  ['sopFineDeduction', 'Denda SOP'],
  ['stockFineDeduction', 'Denda stok'],
  ['sanctionDeduction', 'Denda / sanksi lain'],
  ['officeAbsentDeduction', 'Tidak masuk tanpa keterangan'],
  ['kasbonDeduction', 'Cicilan kasbon'],
  ['bpjsKesehatan', 'BPJS Kesehatan'],
  ['bpjsKetenagakerjaan', 'BPJS Ketenagakerjaan'],
  ['otherDeduction', 'Potongan lain'],
];

/** Pendapatan dan potongan satu baris (sama dengan payrollTotals di backend). */
export function rowTotals(r: PayrollRow) {
  const gross = EARNINGS.reduce((n, [k]) => n + Number(r[k] ?? 0), 0);
  const deductions = DEDUCTIONS.filter(([k]) => k !== 'kasbonDeduction').reduce((n, [k]) => n + Number(r[k] ?? 0), 0);
  const outside = Number(r.monthlyBonus ?? 0) + Number(r.dailyBonus ?? 0);
  return { gross, deductions, kasbon: Number(r.kasbonDeduction), net: Number(r.netSalary), outside };
}

const ADJUSTABLE: { key: keyof PayrollRow; label: string; minus?: boolean }[] = [
  { key: 'serviceCharge', label: 'Service charge' },
  { key: 'otherEarning', label: 'Bonus lain (ditransfer)' },
  { key: 'stockFineDeduction', label: 'Denda stok', minus: true },
  { key: 'sanctionDeduction', label: 'Denda / sanksi lain', minus: true },
  { key: 'bpjsKesehatan', label: 'BPJS Kesehatan', minus: true },
  { key: 'bpjsKetenagakerjaan', label: 'BPJS Ketenagakerjaan', minus: true },
  { key: 'otherDeduction', label: 'Potongan lain', minus: true },
];
const OUTSIDE: { key: 'monthlyBonus' | 'dailyBonus'; label: string }[] = [
  { key: 'monthlyBonus', label: 'Bonus bulanan' },
  { key: 'dailyBonus', label: 'Bonus harian (total periode)' },
];

/** Baris yang punya penyesuaian manual HR. */
export function hasAdjustment(r: PayrollRow) {
  return Boolean(r.adjustmentNote) || [...ADJUSTABLE.map((a) => a.key), 'sopFineDeduction', 'monthlyBonus', 'dailyBonus'].some((k) => Number(r[k as keyof PayrollRow]));
}

/** Lama kerja dari bulan penuh: "1 tahun 4 bulan". */
function tenureText(months: number) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} tahun`, `${m} bulan`].filter(Boolean).join(' ');
}

/** Keterangan cara hitung tiap komponen untuk rincian. */
export function componentNote(row: PayrollRow, key: keyof PayrollRow): string | null {
  const b = row.breakdown;
  switch (key) {
    case 'basicSalary':
      if (row.isOffice || !b?.dailyRate) return null;
      return b.basicDays != null
        ? `Gaji harian ${rp(b.dailyRate)} × ${b.basicDays} hari berjalan (digenapkan penuh di akhir periode)`
        : `Gaji harian ${rp(b.dailyRate)}; periode penuh, digenapkan`;
    case 'mealAllowance':
      if (b?.mealDays == null) return null;
      return `${b.mealDays} hari masuk tepat waktu${b.late.length ? `; ${b.late.length} hari telat tanpa uang makan` : ''}`;
    case 'attendanceAllowance':
      return b ? `${b.unusedOff} jatah off tidak diambil` : null;
    case 'overtimePay':
      return `${row.daysPresent} hari masuk`;
    case 'tenureAllowance':
      return row.employee.joinDate
        ? `Masuk ${fmtDate(row.employee.joinDate)}; ${tenureText(row.tenureMonths)} s.d. tutup buku ${fmtDate(row.periodEnd)}`
        : `Bulan kerja ke-${row.tenureMonths + 1}`;
    case 'familyAllowance':
      return 'Status menikah';
    case 'bonusIncentive':
      return row.kpiScore !== null ? `KPI ${row.kpiScore}${row.kpiGrade ? `, nilai ${row.kpiGrade}` : ''}` : null;
    case 'latePenalty':
      return b ? `${b.late.length} hari telat` : null;
    case 'breakLatePenalty':
      return `${row.breakLateCharged} dari ${row.breakLateMinutes} menit dipotong`;
    case 'unpaidDeduction':
      return [row.unpaidLeaveDays && `${row.unpaidLeaveDays} izin/sakit tidak dibayar`, row.absentDays && `${row.absentDays} mangkir`, row.offExcessDays && `${row.offExcessDays} off lewat jatah`]
        .filter(Boolean)
        .join(', ') || null;
    default:
      return null;
  }
}

/** Simpan Blob sebagai berkas unduhan. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Slip gaji lengkap satu karyawan, dengan tombol Unduh PDF. */
export function PayslipDialog({ row, outletName, onClose }: { row: PayrollRow; outletName: string; onClose: () => void }) {
  const t = rowTotals(row);
  const b = row.breakdown;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const line = (label: string, value: string | number, minus = false, note?: string | null) => (
    <div key={label} className="py-0.5">
      <div className="flex justify-between gap-4">
        <span className="text-slate-700">{label}</span>
        <span className={`tabular-nums ${minus ? 'text-rose-700' : 'text-slate-900'}`}>{minus ? `−${rp(value)}` : rp(value)}</span>
      </div>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
  const kasbons = row.kasbonAllocations ?? [];
  // Supervisor/Asisten Supervisor tetap dapat uang makan walau telat
  const noMeal = b?.mealDays != null && b.mealDays < row.daysPresent;
  const breakRate = row.breakLateCharged ? Number(row.breakLatePenalty) / row.breakLateCharged : 0;

  async function download() {
    setBusy(true);
    setError(null);
    try {
      saveBlob(
        await apiBlob(`/payroll/${row.id}/slip.pdf`),
        `Slip Gaji ${row.employee.fullName} ${row.periodYear}-${String(row.periodMonth).padStart(2, '0')}.pdf`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Slip gaji ${row.employee.fullName}`} onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <div>
          <p className="font-semibold text-slate-900">Barokah Grup · {outletName}</p>
          <p className="text-slate-600">
            {row.employee.fullName} · NIK {row.employee.nik} · {row.employee.position.title} · bulan kerja ke-{row.tenureMonths + 1}
          </p>
          <p className="text-slate-600">
            Periode {fmtDate(row.periodStart)} – {fmtDate(row.periodEnd)} ·{' '}
            {row.status === 'DRAFT' ? 'Draf' : row.isPaid ? 'Final, sudah dibayar' : 'Final'}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-900">Pendapatan (ditransfer)</p>
            {EARNINGS.filter(([k]) => k === 'basicSalary' || Number(row[k])).map(([k, label]) => line(label, String(row[k]), false, componentNote(row, k)))}
            <div className="flex justify-between border-t border-slate-100 pt-1 font-medium">
              <span>Total pendapatan</span>
              <span className="tabular-nums">{rp(t.gross)}</span>
            </div>
          </div>
          <div>
            <p className="font-semibold text-slate-900">Potongan</p>
            {DEDUCTIONS.filter(([k]) => Number(row[k])).map(([k, label]) => line(label, String(row[k]), true, componentNote(row, k)))}
            {kasbons.length > 0 && (
              <ul className="text-xs text-slate-500">
                {kasbons.map((k) => (
                  <li key={k.kasbonId}>
                    Kasbon{k.disbursedAt ? ` ${fmtDate(k.disbursedAt)}` : ''}{k.loanAmount ? ` sebesar ${rp(k.loanAmount)}` : ''}: cicilan {rp(k.amount)}
                  </li>
                ))}
              </ul>
            )}
            {(row.sopFines ?? []).map((f) => (
              <p key={f.code} className="text-xs text-slate-500">
                {SOP_FINES.find((x) => x.code === f.code)?.label ?? f.code} × {f.qty}: {rp(f.amount)}
              </p>
            ))}
            {!DEDUCTIONS.some(([k]) => Number(row[k])) && <p className="text-slate-500">Tidak ada potongan.</p>}
          </div>
        </div>
        <div className="rounded-md border border-slate-200 p-3">
          <p className="font-semibold text-slate-900">Ringkasan uang yang diterima</p>
          {line('A. Gaji yang ditransfer akhir bulan', row.netSalary)}
          {line('B. Pendapatan di luar gaji (bonus bulanan + harian)', t.outside)}
          <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold text-slate-900">
            <span>Total pendapatan bulan ini (A + B)</span>
            <span className="tabular-nums">{rp(t.net + t.outside)}</span>
          </div>
          {row.adjustmentNote && <p className="mt-1 text-xs text-slate-600">Catatan HR: {row.adjustmentNote}</p>}
        </div>
        {row.isOffice ? (
          <p className="text-slate-600">
            Hari kerja {row.daysEmployed} (Senin–Sabtu, di luar tanggal merah keagamaan) · hadir {row.daysPresent} · tidak masuk tanpa
            keterangan {row.absentDays} · terlambat {row.lateMinutes} menit (dicatat, tanpa denda)
          </p>
        ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-900">Off dan tidak masuk</p>
            {!b ? (
              <p className="text-slate-500">Hitung ulang draf untuk melihat rincian.</p>
            ) : !b.hasRoster ? (
              <p className="text-slate-500">Jadwal kerja periode ini belum dibuat, jadi off tidak dihitung.</p>
            ) : (
              <p className="text-xs text-slate-600">
                Hadir {row.daysPresent} hari · off {b.offTaken} dari jatah {b.offQuota}
                {b.offExcessDays > 0 && ` · ${b.offExcessDays} hari melebihi jatah`}
              </p>
            )}
            <ul className="mt-1">
              {(b?.days ?? []).map((d) => (
                <li key={`${d.date}${d.kind}`} className="flex justify-between gap-3 py-0.5">
                  <span className="text-slate-700">{fmtDay(d.date)}</span>
                  <span className={d.unpaid || (d.kind === 'OFF' && d.dayType !== 'WEEKDAY') ? 'text-rose-700' : 'text-slate-700'}>
                    {KIND_LABEL[d.kind]}
                    {d.dayType === 'WEEKEND' ? ' · akhir pekan' : d.dayType === 'HOLIDAY' ? ' · libur nasional' : ''}
                    {d.unpaid ? ' · tidak dibayar' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900">Terlambat</p>
            {!(b?.late ?? []).length && <p className="text-slate-500">{row.lateMinutes ? `Total ${row.lateMinutes} menit.` : 'Tidak pernah terlambat.'}</p>}
            <ul>
              {(b?.late ?? []).map((l) => (
                <li key={l.date} className="flex justify-between gap-3 py-0.5">
                  <span className="text-slate-700">
                    {fmtDay(l.date)}
                    {l.clockIn && <span className="text-slate-500"> · masuk {l.clockIn}</span>}
                  </span>
                  <span className="tabular-nums text-slate-900">
                    {l.minutes} menit
                    {(noMeal || Number(row.latePenalty) > 0) && (
                      <span className="text-xs text-rose-700">
                        {' · '}
                        {[noMeal && 'tanpa uang makan', Number(row.latePenalty) > 0 && `denda ${rp(Number(row.latePenalty) / (b?.late.length || 1))}`].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {(b?.late ?? []).length > 0 && (
              <p className="border-t border-slate-100 pt-1 font-medium">
                Total {(b?.late ?? []).length} hari, {row.lateMinutes} menit{Number(row.latePenalty) ? ` · −${rp(row.latePenalty)}` : ''}
              </p>
            )}
            <p className="mt-3 font-semibold text-slate-900">Terlambat istirahat</p>
            {!(b?.breakLate ?? []).length && <p className="text-slate-500">Tidak pernah terlambat kembali dari istirahat.</p>}
            <ul>
              {(b?.breakLate ?? []).map((l) => (
                <li key={l.date} className="flex justify-between gap-3 py-0.5">
                  <span className="text-slate-700">{fmtDay(l.date)}</span>
                  <span className={`tabular-nums ${l.charged ? 'text-rose-700' : 'text-slate-900'}`}>
                    {l.minutes} menit · {l.charged ? `${l.charged} dipotong${breakRate ? ` = ${rp(l.charged * breakRate)}` : ''}` : 'ditoleransi'}
                  </span>
                </li>
              ))}
            </ul>
            {(b?.breakLate ?? []).length > 0 && (
              <p className="border-t border-slate-100 pt-1 font-medium">
                Total {row.breakLateMinutes} menit · {row.breakLateCharged} dipotong
                {Number(row.breakLatePenalty) ? ` · −${rp(row.breakLatePenalty)}` : ''}
              </p>
            )}
          </div>
        </div>
        )}
        {error && (
          <p role="alert" className="alert-error">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Tutup
        </button>
        <button type="button" onClick={download} disabled={busy} className="btn btn-primary px-4">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} Unduh PDF
        </button>
      </div>
    </Dialog>
  );
}

/** Ubah penyesuaian manual satu draf gaji. Mengembalikan daftar gaji terbaru lewat onSaved. */
export function AdjustDialog<T>({ row, onClose, onSaved }: { row: PayrollRow; onClose: () => void; onSaved: (list: T) => void }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries([...ADJUSTABLE, ...OUTSIDE].map((a) => [a.key, String(Number(row[a.key] ?? 0))])),
  );
  const [fines, setFines] = useState<Record<string, string>>(
    Object.fromEntries(SOP_FINES.map((f) => [f.code, String(row.sopFines?.find((x) => x.code === f.code)?.qty ?? 0)])),
  );
  const [fineRates, setFineRates] = useState<Record<string, number> | null>(null);
  const [note, setNote] = useState(row.adjustmentNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ settings: Record<string, number> }>(`/payroll/settings/outlets/${row.outletId}`)
      .then((r) => setFineRates(r.settings))
      .catch((e) => setError((e as Error).message));
  }, [row.outletId]);

  const amount = (k: string) => Math.max(0, Number(values[k]) || 0);
  const qty = (code: string) => Math.max(0, Math.floor(Number(fines[code]) || 0));
  const fineTotal = fineRates ? SOP_FINES.reduce((n, f) => n + qty(f.code) * (fineRates[f.rule] ?? 0), 0) : Number(row.sopFineDeduction);
  const oldManual = ADJUSTABLE.reduce((n, a) => n + (a.minus ? -1 : 1) * Number(row[a.key]), 0) - Number(row.sopFineDeduction);
  const newManual = ADJUSTABLE.reduce((n, a) => n + (a.minus ? -1 : 1) * amount(a.key), 0) - fineTotal;
  const net = Number(row.netSalary) - oldManual + newManual;
  const outside = OUTSIDE.reduce((n, o) => n + amount(o.key), 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = {
        ...Object.fromEntries([...ADJUSTABLE, ...OUTSIDE].map((a) => [a.key, amount(a.key)])),
        sopFines: SOP_FINES.map((f) => ({ code: f.code, qty: qty(f.code) })).filter((f) => f.qty > 0),
        adjustmentNote: note.trim() || null,
      };
      onSaved(await apiFetch<T>(`/payroll/${row.id}/adjustments`, { method: 'PUT', body: JSON.stringify(body) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const money = (a: { key: string; label: string }) => (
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
    <Dialog title={`Ubah gaji ${row.employee.fullName}`} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4 text-sm">
        <p className="text-slate-600">
          Gaji pokok, uang makan, tunjangan, KPI, hari tanpa gaji, terlambat, denda off dan kasbon dihitung otomatis dari data. Isian di
          sini tetap tersimpan saat gaji dihitung ulang.
        </p>
        <fieldset>
          <legend className="font-semibold text-slate-900">Tambahan pendapatan (ditransfer)</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">{ADJUSTABLE.filter((a) => !a.minus).map(money)}</div>
        </fieldset>
        <fieldset>
          <legend className="font-semibold text-slate-900">Denda SOP (jumlah kejadian)</legend>
          <div className="mt-2 grid gap-2">
            {SOP_FINES.map((f) => (
              <label key={f.code} className="flex items-center justify-between gap-3">
                <span className="text-slate-700">
                  {f.label}
                  {fineRates && <span className="text-slate-500"> · {rp(fineRates[f.rule] ?? 0)}</span>}
                </span>
                <input
                  type="number"
                  min={0}
                  max={31}
                  inputMode="numeric"
                  aria-label={`${f.label}, jumlah kejadian`}
                  value={fines[f.code]}
                  onChange={(e) => setFines({ ...fines, [f.code]: e.target.value })}
                  className="input w-20 tabular-nums"
                />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="font-semibold text-slate-900">Potongan lain</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">{ADJUSTABLE.filter((a) => a.minus).map(money)}</div>
        </fieldset>
        <fieldset>
          <legend className="font-semibold text-slate-900">Pendapatan di luar gaji (tidak ditransfer bersama gaji)</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">{OUTSIDE.map(money)}</div>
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
        <div className="rounded-md bg-slate-50 px-3 py-2">
          <p className="flex justify-between">
            <span className="text-slate-700">Gaji bersih (ditransfer) menjadi</span>
            <span className={`font-semibold tabular-nums ${net < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{rp(net)}</span>
          </p>
          <p className="flex justify-between">
            <span className="text-slate-700">Total pendapatan bulan ini (+ di luar gaji)</span>
            <span className="font-semibold tabular-nums text-slate-900">{rp(net + outside)}</span>
          </p>
        </div>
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

const OFFICE_FIELDS: { key: 'basicSalary' | 'tenureAllowance' | 'transportAllowance' | 'bonusIncentive' | 'kasbonDeduction'; label: string }[] = [
  { key: 'basicSalary', label: 'Gaji pokok' },
  { key: 'tenureAllowance', label: 'Tunjangan lama bekerja' },
  { key: 'transportAllowance', label: 'Tunjangan transportasi' },
  { key: 'bonusIncentive', label: 'Insentif' },
  { key: 'kasbonDeduction', label: 'Kasbon (dipotong)' },
];

/** Isian manual gaji staf Kantor; nilainya jadi templat bulan berikutnya. */
export function OfficeAdjustDialog<T>({ row, onClose, onSaved }: { row: PayrollRow; onClose: () => void; onSaved: (list: T) => void }) {
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(OFFICE_FIELDS.map((f) => [f.key, String(Number(row[f.key] ?? 0))])));
  const [note, setNote] = useState(row.adjustmentNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = (k: string) => Math.max(0, Number(values[k]) || 0);
  const net = Math.max(
    0,
    OFFICE_FIELDS.reduce((n, f) => n + (f.key === 'kasbonDeduction' ? -1 : 1) * amount(f.key), 0) - Number(row.officeAbsentDeduction),
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...Object.fromEntries(OFFICE_FIELDS.map((f) => [f.key, amount(f.key)])), adjustmentNote: note.trim() || null };
      onSaved(await apiFetch<T>(`/payroll/${row.id}/office`, { method: 'PUT', body: JSON.stringify(body) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Gaji kantor ${row.employee.fullName}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4 text-sm">
        <p className="text-slate-600">
          Semua angka diisi manual dan menjadi templat bulan berikutnya. Potongan tidak masuk tanpa keterangan dihitung otomatis dari absensi.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {OFFICE_FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-slate-700">{f.label}</span>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">Rp</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  inputMode="numeric"
                  aria-label={f.label}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className="input pl-9 tabular-nums"
                />
              </div>
            </label>
          ))}
        </div>
        <label className="block">
          <span className="text-slate-700">Catatan</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} className="input mt-1" />
        </label>
        <div className="rounded-md bg-slate-50 px-3 py-2">
          <p className="flex justify-between">
            <span className="text-slate-700">Tidak masuk tanpa keterangan ({row.absentDays} hari)</span>
            <span className="tabular-nums text-rose-700">−{rp(row.officeAbsentDeduction)}</span>
          </p>
          <p className="flex justify-between">
            <span className="text-slate-700">Gaji bersih menjadi</span>
            <span className="font-semibold tabular-nums text-slate-900">{rp(net)}</span>
          </p>
        </div>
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
