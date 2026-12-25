'use client';

import React, { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { todayYmd } from '@/lib/ymd';
import Dialog from '@/components/Dialog';
import { EmployeeDayDialog } from '@/components/MonthlyAttendanceModule';

/** Rincian yang disimpan saat gaji dihitung; hanya bagian yang dipakai di layar daftar. */
export interface PayrollBreakdown {
  /** Hasil hitung asli dari angka yang diganti HR */
  auto?: Record<string, number>;
  hasRoster?: boolean;
  offQuota?: number;
  offTaken?: number;
  /** Gaji pertama (genap 1 bulan) atau kedua (sampai tutup buku) karyawan baru */
  stage?: 'FIRST' | 'SECOND';
}

interface SlipLine {
  label: string;
  amount: number;
  note: string | null;
}
/** Isi slip siap tampil dari backend (payslip-view.ts), sama dengan PDF dan aplikasi kru. */
export interface SlipView {
  days: { date: string; tone: 'HADIR' | 'TELAT' | 'ISTIRAHAT' | 'OFF' | 'CUTI' | 'ABSEN' | 'KOSONG'; label: string; notes: string[] }[];
  daysNote: string | null;
  stats: { label: string; value: string }[];
  earnings: SlipLine[];
  deductions: SlipLine[];
  outside: SlipLine[];
  gross: number;
  totalDeductions: number;
  net: number;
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
  cashOvertime: string;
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
  /** Angka otomatis yang diganti HR ({ kolom: nominal }) */
  overrides?: Record<string, number>;
  breakdown: PayrollBreakdown | null;
  slip: SlipView;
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
const monthDay = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Denda SOP yang dipilih HR; nominal dari Aturan Gaji (sama dengan SOP_FINES di backend). */
export const SOP_FINES = [
  { code: 'SHORT_NOTICE', label: 'Pengajuan off mendadak (< H-3)', rule: 'fineShortNotice' },
  { code: 'SICK_NO_LETTER', label: 'Sakit di weekend/libur nasional tanpa surat dokter', rule: 'fineSickNoLetter' },
  { code: 'HALF_DAY', label: 'Masuk 25–50% jam kerja di weekend/libur nasional', rule: 'fineHalfDay' },
  { code: 'QUARTER_DAY', label: 'Masuk < 25% jam kerja di weekend/libur nasional', rule: 'fineQuarterDay' },
] as const;

const EARNINGS: [keyof PayrollRow, string][] = [
  ['basicSalary', 'Gaji pokok'],
  ['mealAllowance', 'Uang makan'],
  ['tenureAllowance', 'Tunjangan masa kerja'],
  ['transportAllowance', 'Tunjangan transportasi'],
  ['familyAllowance', 'Tunjangan keluarga'],
  ['attendanceAllowance', 'Tunjangan full hadir'],
  ['bonusIncentive', 'Tunjangan prestasi'],
  ['overtimePay', 'Lembur'],
  ['serviceCharge', 'Service charge'],
  ['otherEarning', 'Bonus lain'],
];
const DEDUCTIONS: [keyof PayrollRow, string][] = [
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
  const outside = Number(r.monthlyBonus ?? 0) + Number(r.dailyBonus ?? 0) + Number(r.cashOvertime ?? 0);
  return { gross, deductions, kasbon: Number(r.kasbonDeduction), net: Number(r.netSalary), outside };
}

/** Baris yang menentukan status periode: sesudah outlet final, gaji pertama yang belum genap 1 bulan tidak dihitung (sama dengan backend). */
export function countedRows(rows: PayrollRow[], today: string) {
  return rows.some((r) => r.status === 'FINALIZED') ? rows.filter((r) => r.status === 'FINALIZED' || r.periodEnd.slice(0, 10) < today) : rows;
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

/** Hasil hitung otomatis yang boleh diganti HR (sama dengan OVERRIDABLE di backend). */
const AUTO: { key: keyof PayrollRow; label: string; minus?: boolean }[] = [
  { key: 'basicSalary', label: 'Gaji pokok' },
  { key: 'mealAllowance', label: 'Uang makan' },
  { key: 'tenureAllowance', label: 'Tunjangan masa kerja' },
  { key: 'familyAllowance', label: 'Tunjangan keluarga' },
  { key: 'attendanceAllowance', label: 'Tunjangan full hadir' },
  { key: 'bonusIncentive', label: 'Tunjangan prestasi (KPI)' },
  { key: 'overtimePay', label: 'Lembur' },
  { key: 'unpaidDeduction', label: 'Hari tanpa gaji', minus: true },
  { key: 'breakLatePenalty', label: 'Terlambat istirahat', minus: true },
  { key: 'offFine', label: 'Denda off', minus: true },
  { key: 'kasbonDeduction', label: 'Cicilan kasbon', minus: true },
];

/** Baris yang punya penyesuaian manual HR. */
export function hasAdjustment(r: PayrollRow) {
  return Boolean(r.adjustmentNote) || Object.keys(r.overrides ?? {}).length > 0 || [...ADJUSTABLE.map((a) => a.key), 'sopFineDeduction', 'monthlyBonus', 'dailyBonus'].some((k) => Number(r[k as keyof PayrollRow]));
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

const TONE: Record<SlipView['days'][number]['tone'], string> = {
  HADIR: 'bg-emerald-100 text-emerald-950',
  TELAT: 'bg-yellow-300 text-ink',
  ISTIRAHAT: 'bg-orange-200 text-ink',
  OFF: 'bg-violet-800 text-white',
  CUTI: 'bg-blue-800 text-white',
  ABSEN: 'bg-rose-700 text-white',
  KOSONG: 'bg-slate-100 text-slate-600',
};

/** Pendapatan atau potongan dengan cara hitungnya; dipakai di slip dan rincian baris gaji. */
function SlipLines({ title, total, lines, less = false }: { title: string; total: number; lines: SlipLine[]; less?: boolean }) {
  const money = (v: number) => (less && v ? `−${rp(v)}` : rp(v));
  return (
    <div>
      <h3 className={`flex justify-between gap-3 text-base font-bold ${less ? 'text-rose-700' : 'text-emerald-800'}`}>
        <span>{title}</span>
        <span className="whitespace-nowrap tabular-nums">{money(total)}</span>
      </h3>
      {lines.length === 0 && <p className="py-2 text-slate-600">Tidak ada potongan.</p>}
      <dl>
        {lines.map((l, i) => (
          <div key={i} className="flex justify-between gap-3 border-b border-slate-200 py-1.5">
            <dt>
              <span className={`font-semibold ${l.amount ? 'text-slate-900' : 'text-slate-600'}`}>{l.label}</span>
              {l.note && <span className="block text-xs text-slate-600">{l.note}</span>}
            </dt>
            <dd className={`whitespace-nowrap font-semibold tabular-nums ${!l.amount ? 'text-slate-600' : less ? 'text-rose-700' : 'text-slate-900'}`}>{money(l.amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Kalender kehadiran satu periode; dengan `onPick`, hari yang sudah lewat bisa diklik untuk diubah. */
function SlipCalendar({ days, onPick }: { days: SlipView['days']; onPick?: (date: string) => void }) {
  const lead = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const today = todayYmd();
  return (
    <>
      <div aria-hidden className="mt-2 grid grid-cols-7 gap-1 text-xs text-slate-600">
        {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map((d) => (
          <span key={d}>
            <span className="sm:hidden">{d.slice(0, 3)}</span>
            <span className="hidden sm:inline">{d}</span>
          </span>
        ))}
      </div>
      <ol className="mt-1 grid grid-cols-7 gap-1">
        {days.map((d, i) => {
          const style = i === 0 ? { gridColumnStart: lead + 1 } : undefined;
          const box = `rounded p-1.5 text-xs leading-tight sm:min-h-[3.75rem] ${TONE[d.tone]}`;
          const body = (
            <>
              <span className="font-bold">{i === 0 || d.date.endsWith('-01') ? monthDay.format(new Date(`${d.date}T00:00:00Z`)) : Number(d.date.slice(8))}</span>
              <span className="sr-only sm:not-sr-only sm:mt-0.5 sm:block">
                <span className="block font-semibold">{d.label}</span>
                {d.notes.map((x) => (
                  <span key={x} className="block text-[12px]">{x}</span>
                ))}
              </span>
            </>
          );
          return onPick && d.date < today ? (
            <li key={d.date} style={style} className="flex">
              <button type="button" title="Ubah hari ini" onClick={() => onPick(d.date)} className={`min-h-11 w-full text-left align-top outline-offset-1 hover:outline hover:outline-2 hover:outline-ink ${box} flex flex-col`}>
                {body}
              </button>
            </li>
          ) : (
            <li key={d.date} style={style} className={`min-h-9 ${box}`}>
              {body}
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Isi slip: dipakai dialog slip dan pratinjau saat nama karyawan disorot. */
export function SlipBody({ row, outletName }: { row: PayrollRow; outletName: string }) {
  const { slip } = row;
  const special = slip.days.filter((d) => d.tone !== 'HADIR' && d.tone !== 'KOSONG');
  return (
    <>
      <div className="-mx-5 bg-blue-800 text-white sm:flex">
        <div className="min-w-0 flex-1 px-5 py-4">
          <p className="text-xl font-bold leading-tight">{row.employee.fullName}</p>
          <p className="mt-1">
            {row.employee.position.title}, {outletName}
          </p>
          <p>NIK {row.employee.nik}</p>
        </div>
        <div className="flex flex-col justify-end bg-yellow-300 px-5 py-4 text-ink sm:w-60">
          <p>{row.isPaid ? 'Sudah ditransfer' : row.status === 'DRAFT' ? 'Gaji bersih, masih draf' : 'Gaji bersih, sudah final'}</p>
          <p className="text-2xl font-bold tabular-nums tracking-tight">{rp(slip.net)}</p>
          <p className="text-xs">
            {rp(slip.gross)} dikurangi {rp(slip.totalDeductions)}
          </p>
        </div>
      </div>

      <section className="pt-2">
        <h3 className="text-base font-bold text-slate-900">
          Kehadiran {fmtDate(row.periodStart)} sampai {fmtDate(row.periodEnd)}
        </h3>
        <SlipCalendar days={slip.days} />
        {/* Di HP kotak kalender terlalu sempit untuk tulisan, jadi hari yang bukan hadir biasa ditulis di bawahnya */}
        <ul aria-hidden className="mt-2 sm:hidden">
          {special.map((d) => (
            <li key={d.date} className="flex justify-between gap-3 border-b border-slate-200 py-1.5">
              <span className="flex items-center gap-2 whitespace-nowrap">
                <span className={`h-3 w-3 rounded-sm ${TONE[d.tone]}`} />
                {dayFmt.format(new Date(`${d.date}T00:00:00Z`))}
              </span>
              <span className="text-right text-slate-900">{[d.label, ...d.notes].join(', ')}</span>
            </li>
          ))}
        </ul>
        {slip.daysNote && <p className="mt-1.5 text-xs text-slate-600">{slip.daysNote}</p>}
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-y-2 border-ink py-2.5 sm:flex sm:justify-between">
          {slip.stats.map((s) => (
            <div key={s.label}>
              <dt className="text-xs text-slate-600">{s.label}</dt>
              <dd className="font-bold text-slate-900">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-x-8 gap-y-5 pt-1 sm:grid-cols-2">
        <SlipLines title="Pendapatan" total={slip.gross} lines={slip.earnings} />
        <SlipLines title="Potongan" total={slip.totalDeductions} lines={slip.deductions} less />
      </section>
      {slip.outside.length > 0 && <SlipLines title="Di luar gaji, tidak ditransfer" total={slip.outside.reduce((n, o) => n + o.amount, 0)} lines={slip.outside} />}
      {row.adjustmentNote && <p>Catatan HR: {row.adjustmentNote}</p>}
    </>
  );
}

/** Slip gaji satu karyawan: kalender kehadiran beserta akibatnya ke gaji, lalu rincian uangnya. */
export function PayslipDialog({ row, outletName, onClose }: { row: PayrollRow; outletName: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <Dialog title="Slip gaji" onClose={onClose} wide>
      <SlipBody row={row} outletName={outletName} />
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
      {/* Selalu terlihat: slip panjang tetap terbuka dari atas walau fokus awal ada di tombol ini */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">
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
export function AdjustDialog<T>({ row, onClose, onSaved, onRecalculated }: { row: PayrollRow; onClose: () => void; onSaved: (list: T) => void; /** Kehadiran diubah: daftar terbaru, dialog tetap terbuka */ onRecalculated: (list: T) => void }) {
  // Sama dengan @Roles PUT /attendance-manual
  const canEditDays = ['SUPER_ADMIN', 'HR_ADMIN'].includes(getSessionUser()?.role ?? '');
  const [day, setDay] = useState<string | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  // Hanya angka yang diganti; selain itu mengikuti hitungan otomatis terbaru
  const [over, setOver] = useState<Record<string, string>>(Object.fromEntries(Object.entries(row.overrides ?? {}).map(([k, v]) => [k, String(v)])));
  const autoOf = (k: keyof PayrollRow) => row.breakdown?.auto?.[k] ?? Number(row[k] ?? 0);
  const changed = (k: string) => over[k] !== undefined && over[k].trim() !== '' && Number(over[k]) !== autoOf(k as keyof PayrollRow);
  const valueOf = (k: keyof PayrollRow) => (changed(k) ? Math.max(0, Number(over[k]) || 0) : autoOf(k));
  const resetOver = (k: string) => setOver(({ [k]: _, ...rest }) => rest);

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
  const newManual = ADJUSTABLE.reduce((n, a) => n + (a.minus ? -1 : 1) * amount(a.key), 0) - fineTotal;
  // Sama dengan backend: hasil hitung tidak pernah minus sebelum isian HR
  const diff = AUTO.reduce((n, a) => n + (a.key === 'kasbonDeduction' ? 0 : (a.minus ? -1 : 1) * (valueOf(a.key) - autoOf(a.key))), 0);
  const autoNet = Math.max(0, AUTO.reduce((n, a) => n + (a.key === 'kasbonDeduction' ? 0 : (a.minus ? -1 : 1) * autoOf(a.key)), 0) - Number(row.latePenalty));
  const net = autoNet + diff + newManual - valueOf('kasbonDeduction');
  const outside = OUTSIDE.reduce((n, o) => n + amount(o.key), 0) + Number(row.cashOvertime ?? 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = {
        ...Object.fromEntries([...ADJUSTABLE, ...OUTSIDE].map((a) => [a.key, amount(a.key)])),
        overrides: Object.fromEntries(AUTO.filter((a) => changed(a.key)).map((a) => [a.key, valueOf(a.key)])),
        sopFines: SOP_FINES.map((f) => ({ code: f.code, qty: qty(f.code) })).filter((f) => f.qty > 0),
        adjustmentNote: note.trim() || null,
      };
      onSaved(await apiFetch<T>(`/payroll/${row.id}/adjustments`, { method: 'PUT', body: JSON.stringify(body) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function dayChanged() {
    setDay(null);
    setRecalculating(true);
    setError(null);
    try {
      onRecalculated(await apiFetch<T>('/payroll/generate', { method: 'POST', body: JSON.stringify({ outletId: row.outletId, year: row.periodYear, month: row.periodMonth }) }));
    } catch (err) {
      setError(`Kehadiran tersimpan, tetapi gaji belum dihitung ulang: ${(err as Error).message}`);
    } finally {
      setRecalculating(false);
    }
  }

  const autoMoney = (a: (typeof AUTO)[number]) => (
    <div key={a.key} className={`rounded-md px-2.5 py-2 ${changed(a.key) ? 'bg-cyan-300 text-ink' : ''}`}>
      <label className="block">
        <span className={changed(a.key) ? 'font-semibold' : 'text-slate-700'}>{a.label}</span>
        <div className="relative mt-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">Rp</span>
          <input
            type="number"
            min={0}
            step="any"
            inputMode="numeric"
            aria-label={a.label}
            value={over[a.key] ?? String(autoOf(a.key))}
            onChange={(e) => setOver({ ...over, [a.key]: e.target.value })}
            onBlur={() => !changed(a.key) && resetOver(a.key)}
            className="input pl-9 tabular-nums"
          />
        </div>
      </label>
      {changed(a.key) && (
        <button type="button" onClick={() => resetOver(a.key)} className="mt-1 min-h-9 text-left text-xs font-semibold underline underline-offset-4 sm:min-h-0">
          Kembalikan ke hitungan otomatis, {rp(autoOf(a.key))}
        </button>
      )}
    </div>
  );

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
        <section>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            Kehadiran {recalculating && <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /><span className="text-xs font-medium">Menghitung ulang gaji…</span></>}
          </h3>
          <p className="text-slate-700">
            {canEditDays
              ? 'Klik tanggal yang sudah lewat untuk mengubahnya. Gaji langsung dihitung ulang.'
              : 'Kehadiran hanya bisa diubah Super Admin atau Admin HR.'}
          </p>
          <SlipCalendar days={row.slip.days} onPick={canEditDays && !recalculating ? setDay : undefined} />
        </section>
        <p className="rounded-md bg-slate-100 px-3 py-2 text-slate-900">
          Angka di bawah dihitung otomatis. Angka yang Anda ganti berhenti ikut absen terbaru sampai dikembalikan ke hitungan otomatis.
        </p>
        <fieldset>
          <legend className="text-base font-bold text-emerald-800">Pendapatan</legend>
          <div className="-mx-2.5 mt-1 grid gap-x-1 gap-y-1 sm:grid-cols-2">{AUTO.filter((a) => !a.minus).map(autoMoney)}</div>
          <div className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">{ADJUSTABLE.filter((a) => !a.minus).map(money)}</div>
        </fieldset>
        <fieldset>
          <legend className="text-base font-bold text-rose-700">Potongan</legend>
          <div className="-mx-2.5 mt-1 grid gap-x-1 gap-y-1 sm:grid-cols-2">{AUTO.filter((a) => a.minus).map(autoMoney)}</div>
          <div className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">{ADJUSTABLE.filter((a) => a.minus).map(money)}</div>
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
          <span className="text-xs text-slate-600">Wajib diisi bila ada angka yang diganti atau ditambah; tampil di slip gaji.</span>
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
          <button type="submit" disabled={busy || recalculating} className="btn btn-primary px-4">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
          </button>
        </div>
      </form>
      {day && (
        <EmployeeDayDialog
          outletId={row.outletId}
          month={`${row.periodYear}-${String(row.periodMonth).padStart(2, '0')}`}
          employee={row.employee}
          date={day}
          onClose={() => setDay(null)}
          onChanged={dayChanged}
        />
      )}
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
