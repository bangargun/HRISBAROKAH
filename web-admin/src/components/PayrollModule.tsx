'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Download, Eye, Loader2, Lock, Pencil, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { AdjustDialog, OfficeAdjustDialog, PayrollRow, PayslipDialog, hasAdjustment, rowTotals, saveBlob } from '@/components/PayrollRowDialogs';

interface OutletOption {
  id: string;
  name: string;
  payrollCutoffDay: number;
}

interface PayrollList {
  outlet: { id: string; name: string; payrollCutoffDay: number };
  period: { start: string; end: string };
  rows: PayrollRow[];
  excluded: { id: string; employeeId: string; fullName: string; createdAt: string }[];
  skipped?: string[];
}

interface Estimate {
  office: boolean;
  asOf: string;
  period: { start: string; end: string };
  rows: {
    employeeId: string;
    fullName: string;
    position: string | null;
    daysPresent: number;
    lateDays: number;
    absentDays: number;
    offTaken: number | null;
    offQuota: number | null;
    fines: number;
    gross: number;
    deductions: number;
    kasbon: number;
    net: number;
  }[];
}

// Sama dengan @Roles di backend payroll.controller.ts
const MARK_PAID_ROLES = ['SUPER_ADMIN', 'FINANCE_ADMIN'];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const stampFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const rp = (v: string | number) => rupiah.format(Number(v));
const ALL = 'ALL';

type OverviewStatus = 'NONE' | 'DRAFT' | 'FINALIZED' | 'PAID';
interface Overview {
  total: { employees: number; gross: number; deductions: number; kasbon: number; net: number; outside: number };
  outlets: {
    outlet: { id: string; name: string };
    period: { start: string; end: string };
    status: OverviewStatus;
    employees: number;
    gross: number;
    deductions: number;
    kasbon: number;
    net: number;
    outside: number;
  }[];
}
const STATUS_LABEL: Record<OverviewStatus, [string, string]> = {
  NONE: ['Belum dihitung', 'bg-slate-100 text-slate-700'],
  DRAFT: ['Draf', 'bg-amber-50 text-amber-800'],
  FINALIZED: ['Final', 'bg-sky-50 text-sky-800'],
  PAID: ['Sudah dibayar', 'bg-emerald-50 text-emerald-800'],
};
const fmtDate = (ymd: string) => dateFmt.format(new Date(`${ymd}T00:00:00Z`));

export default function PayrollModule() {
  const role = getSessionUser()?.role ?? '';
  const canMarkPaid = MARK_PAID_ROLES.includes(role);
  const now = new Date();

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [outletId, setOutletId] = useState('');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<PayrollList | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'generate' | 'finalize' | 'paid' | 'pdf' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<'finalize' | 'paid' | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [viewing, setViewing] = useState<PayrollRow | null>(null);
  const [editing, setEditing] = useState<PayrollRow | null>(null);
  const [removing, setRemoving] = useState<PayrollRow | null>(null);
  const isAll = outletId === ALL;

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets')
      .then((list) => {
        setOutlets(list);
        setOutletId((c) => c || (list.length ? ALL : ''));
        if (list.length === 0) setLoading(false);
      })
      .catch((e) => {
        setNotice({ kind: 'error', text: (e as Error).message });
        setLoading(false);
      });
  }, []);

  const query = `outletId=${outletId}&year=${year}&month=${month}`;
  const load = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    try {
      if (outletId === ALL) {
        setData(null);
        setOverview(await apiFetch<Overview>(`/payroll/overview?year=${year}&month=${month}`));
      } else {
        setOverview(null);
        const list = await apiFetch<PayrollList>(`/payroll?${query}`);
        setData(list);
        // Belum ada draf: tampilkan perkiraan berjalan (tidak disimpan)
        setEstimate(list.rows.length ? null : await apiFetch<Estimate>(`/payroll/estimate?${query}`));
      }
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, [outletId, query, year, month]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = data?.rows ?? [];
  const hasDraft = rows.some((r) => r.status === 'DRAFT');
  // Gaji sendiri tidak boleh diubah, dikeluarkan, atau difinalkan sendiri (kecuali Super Admin), sama dengan backend
  const myId = getSessionUser()?.id;
  const isMine = (r: PayrollRow) => role !== 'SUPER_ADMIN' && Boolean(myId) && r.employee.userId === myId;
  const ownDraft = rows.some((r) => r.status === 'DRAFT' && isMine(r));
  const finalized = rows.length > 0 && !hasDraft;
  const paid = finalized && rows.every((r) => r.isPaid);

  const totals = useMemo(
    () =>
      rows.reduce(
        (t, r) => {
          const x = rowTotals(r);
          return { gross: t.gross + x.gross, deductions: t.deductions + x.deductions, kasbon: t.kasbon + x.kasbon, net: t.net + x.net, outside: t.outside + x.outside };
        },
        { gross: 0, deductions: 0, kasbon: 0, net: 0, outside: 0 },
      ),
    [rows],
  );

  async function downloadAll() {
    setBusy('pdf');
    setNotice(null);
    try {
      saveBlob(await apiBlob(`/payroll/slips.pdf?${query}`), `Slip Gaji ${data?.outlet.name ?? ''} ${year}-${String(month).padStart(2, '0')}.pdf`);
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function removeRow(r: PayrollRow) {
    setRemoving(null);
    setNotice(null);
    try {
      setData(await apiFetch<PayrollList>(`/payroll/${r.id}`, { method: 'DELETE' }));
      setNotice({ kind: 'ok', text: `${r.employee.fullName} dikeluarkan dari gaji periode ini.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  }

  async function restore(x: PayrollList['excluded'][number]) {
    setNotice(null);
    try {
      setData(await apiFetch<PayrollList>(`/payroll/exclusions/${x.id}/restore`, { method: 'POST' }));
      setNotice({ kind: 'ok', text: `${x.fullName} dikembalikan ke gaji periode ini.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  }

  async function run(action: 'generate' | 'finalize' | 'paid') {
    setConfirm(null);
    setBusy(action);
    setNotice(null);
    const path = action === 'generate' ? 'generate' : action === 'finalize' ? 'finalize' : 'mark-paid';
    try {
      const result = await apiFetch<PayrollList>(`/payroll/${path}`, {
        method: 'POST',
        body: JSON.stringify({ outletId, year, month }),
      });
      setData(result);
      const skipped = result.skipped?.length ? ` ${result.skipped.length} karyawan dilewati karena gajinya sudah final di cabang lain.` : '';
      setNotice({
        kind: 'ok',
        text:
          action === 'generate'
            ? `Draf gaji ${result.rows.length} karyawan dihitung.${skipped}`
            : action === 'finalize'
              ? 'Gaji periode ini sudah final. Cicilan kasbon telah dicatat.'
              : 'Gaji periode ini ditandai sudah dibayar.',
      });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const status = !rows.length ? null : paid ? 'Sudah dibayar' : finalized ? 'Final' : 'Draf';

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="payroll-outlet">Cabang</label>
          <select
            id="payroll-outlet"
            value={outletId}
            onChange={(e) => {
              setOutletId(e.target.value);
              setNotice(null);
            }}
            className="input w-auto font-medium"
          >
            {outlets.length > 0 && <option value={ALL}>Semua cabang</option>}
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="payroll-month">Bulan</label>
          <select
            id="payroll-month"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="input w-auto"
          >
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="payroll-year">Tahun</label>
          <select
            id="payroll-year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="input w-auto"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {data && !isAll && (
            <span className="text-slate-600">
              Periode {fmtDate(data.period.start)} – {fmtDate(data.period.end)}
              <span className="text-slate-500"> (tutup buku tgl {data.outlet.payrollCutoffDay})</span>
            </span>
          )}
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${isAll ? 'hidden' : ''}`}>
          {status && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                paid ? 'bg-emerald-50 text-emerald-800' : finalized ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 text-amber-800'
              }`}
            >
              {finalized && <Lock className="h-3 w-3" aria-hidden />}
              {status}
            </span>
          )}
          {!finalized && (
            <button
              type="button"
              onClick={() => run('generate')}
              disabled={!outletId || busy !== null}
              className="btn btn-secondary"
            >
              {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Calculator className="h-4 w-4" aria-hidden />}
              {rows.length ? 'Hitung ulang' : 'Hitung draf'}
            </button>
          )}
          {rows.length > 0 && (
            <button type="button" onClick={downloadAll} disabled={busy !== null} className="btn btn-secondary">
              {busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
              Unduh semua slip
            </button>
          )}
          {hasDraft && (
            <button
              type="button"
              onClick={() => setConfirm('finalize')}
              disabled={busy !== null || ownDraft}
              title={ownDraft ? 'Periode ini berisi gaji Anda sendiri; minta admin lain memfinalkannya' : undefined}
              className="btn btn-primary"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Finalkan
            </button>
          )}
          {finalized && !paid && canMarkPaid && (
            <button
              type="button"
              onClick={() => setConfirm('paid')}
              disabled={busy !== null}
              className="btn btn-primary"
            >
              <Wallet className="h-4 w-4" aria-hidden /> Tandai sudah dibayar
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-md border px-3 py-2 ${
            notice.kind === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {notice.text}
        </p>
      )}

      {isAll ? (
        <AllOutlets overview={overview} loading={loading} onOpen={setOutletId} />
      ) : (
      <>
      {rows.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            { label: 'Total pendapatan', value: totals.gross },
            { label: 'Total potongan', value: totals.deductions },
            { label: 'Cicilan kasbon', value: totals.kasbon },
            { label: 'Total gaji bersih (transfer)', value: totals.net, strong: true },
            { label: 'Di luar gaji (bonus)', value: totals.outside },
          ].map((c) => (
            <div key={c.label} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-slate-600">{c.label}</p>
              <p className={`mt-1 text-xl tabular-nums ${c.strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{rp(c.value)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 p-10 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…
          </div>
        ) : outlets.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada cabang aktif.</p>
        ) : rows.length === 0 && estimate && estimate.rows.length > 0 ? (
          <EstimateTable estimate={estimate} />
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-slate-600">
            <p className="font-medium text-slate-800">Gaji periode ini belum dihitung.</p>
            <p className="mt-1">Tekan &quot;Hitung draf&quot; untuk menghitung gaji semua karyawan aktif cabang ini dari data absen, jadwal, pengajuan dan kasbon.</p>
          </div>
        ) : rows[0].isOffice ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Karyawan</th>
                  <th scope="col" className="px-3 py-3 text-right">Hadir</th>
                  <th scope="col" className="px-3 py-3 text-right">Gaji pokok</th>
                  <th scope="col" className="px-3 py-3 text-right">Tunj. lama bekerja</th>
                  <th scope="col" className="px-3 py-3 text-right">Tunj. transportasi</th>
                  <th scope="col" className="px-3 py-3 text-right">Insentif</th>
                  <th scope="col" className="px-3 py-3 text-right">Kasbon</th>
                  <th scope="col" className="px-3 py-3 text-right">Tidak masuk</th>
                  <th scope="col" className="px-4 py-3 text-right">Gaji bersih</th>
                  <th scope="col" className="px-3 py-3 text-right"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{r.employee.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {r.employee.position.title} · bulan kerja ke-{r.tenureMonths + 1}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">
                      {r.daysPresent}/{r.daysEmployed} hari
                      {r.lateMinutes > 0 && <p className="text-xs text-slate-500">telat {r.lateMinutes} mnt</p>}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-800">{rp(r.basicSalary)}</td>
                    <td className="px-3 py-3 text-right text-slate-800">{rp(r.tenureAllowance)}</td>
                    <td className="px-3 py-3 text-right text-slate-800">{rp(r.transportAllowance)}</td>
                    <td className="px-3 py-3 text-right text-slate-800">{rp(r.bonusIncentive)}</td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.kasbonDeduction) ? 'text-rose-700' : 'text-slate-500'}>
                        {Number(r.kasbonDeduction) ? `−${rp(r.kasbonDeduction)}` : '-'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.officeAbsentDeduction) ? 'text-rose-700' : 'text-slate-500'}>
                        {Number(r.officeAbsentDeduction) ? `−${rp(r.officeAbsentDeduction)}` : '-'}
                      </span>
                      {r.absentDays > 0 && <p className="text-xs text-slate-500">{r.absentDays} hari</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">{rp(r.netSalary)}</td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => setViewing(r)} className="btn btn-ghost h-8 w-8 p-0" title="Lihat slip" aria-label={`Lihat slip ${r.employee.fullName}`}>
                          <Eye className="h-4 w-4" aria-hidden />
                        </button>
                        {r.status === 'DRAFT' && !isMine(r) && (
                          <>
                            <button type="button" onClick={() => setEditing(r)} className="btn btn-ghost h-8 w-8 p-0" title="Isi gaji" aria-label={`Isi gaji ${r.employee.fullName}`}>
                              <Pencil className="h-4 w-4" aria-hidden />
                            </button>
                            <button type="button" onClick={() => setRemoving(r)} className="btn btn-ghost h-8 w-8 p-0 text-rose-700" title="Hapus dari periode ini" aria-label={`Hapus ${r.employee.fullName} dari gaji periode ini`}>
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Karyawan</th>
                  <th scope="col" className="px-3 py-3 text-right">Hadir</th>
                  <th scope="col" className="px-3 py-3 text-right">Gaji pokok</th>
                  <th scope="col" className="px-3 py-3 text-right">Uang makan</th>
                  <th scope="col" className="px-3 py-3 text-right">Tunj. masa kerja</th>
                  <th scope="col" className="px-3 py-3 text-right">Tunj. keluarga</th>
                  <th scope="col" className="px-3 py-3 text-right">Tunj. kehadiran</th>
                  <th scope="col" className="px-3 py-3 text-right">KPI & insentif</th>
                  <th scope="col" className="px-3 py-3 text-right">Izin & mangkir</th>
                  <th scope="col" className="px-3 py-3 text-right">Terlambat</th>
                  <th scope="col" className="px-3 py-3 text-right">Denda</th>
                  <th scope="col" className="px-3 py-3 text-right">Kasbon</th>
                  <th scope="col" className="px-4 py-3 text-right">Gaji bersih</th>
                  <th scope="col" className="px-3 py-3 text-right">Di luar gaji</th>
                  <th scope="col" className="px-3 py-3 text-right"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{r.employee.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {r.employee.position.title} · bulan kerja ke-{r.tenureMonths + 1}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">{r.daysPresent} hari</td>
                    <td className="px-3 py-3 text-right text-slate-800">
                      {rp(r.basicSalary)}
                      {data && r.daysEmployed < Math.round((Date.parse(data.period.end) - Date.parse(data.period.start)) / 86400000) + 1 && (
                        <p className="text-xs text-slate-500">prorata {r.daysEmployed} hari</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-800">{rp(r.mealAllowance)}</td>
                    <td className="px-3 py-3 text-right text-slate-800">{rp(r.tenureAllowance)}</td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.familyAllowance) ? 'text-slate-800' : 'text-slate-500'}>
                        {Number(r.familyAllowance) ? rp(r.familyAllowance) : '-'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.attendanceAllowance) ? 'text-emerald-700' : 'text-slate-500'}>
                        {Number(r.attendanceAllowance) ? rp(r.attendanceAllowance) : '-'}
                      </span>
                      {r.breakdown?.hasRoster && <p className="text-xs text-slate-500">off {r.breakdown.offTaken}/{r.breakdown.offQuota}</p>}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.bonusIncentive) ? 'text-emerald-700' : 'text-slate-500'}>
                        {Number(r.bonusIncentive) ? rp(r.bonusIncentive) : '-'}
                      </span>
                      {r.kpiScore !== null && (
                        <p className="text-xs text-slate-500">
                          KPI {r.kpiScore}{r.kpiGrade ? ` (${r.kpiGrade})` : ', belum lengkap'}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.unpaidDeduction) ? 'text-rose-700' : 'text-slate-500'}>
                        {Number(r.unpaidDeduction) ? `−${rp(r.unpaidDeduction)}` : '-'}
                      </span>
                      {(r.unpaidLeaveDays > 0 || r.absentDays > 0) && (
                        <p className="text-xs text-slate-500">
                          {[r.unpaidLeaveDays && `${r.unpaidLeaveDays} izin`, r.absentDays && `${r.absentDays} mangkir`].filter(Boolean).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.latePenalty) ? 'text-rose-700' : 'text-slate-500'}>
                        {Number(r.latePenalty) ? `−${rp(r.latePenalty)}` : '-'}
                      </span>
                      {r.lateMinutes > 0 && <p className="text-xs text-slate-500">{r.lateMinutes} menit masuk</p>}
                      {Number(r.breakLatePenalty) > 0 && <p className="text-xs text-rose-700">−{rp(r.breakLatePenalty)} istirahat</p>}
                      {r.breakLateMinutes > 0 && <p className="text-xs text-slate-500">{r.breakLateMinutes} mnt istirahat, {r.breakLateCharged} dipotong</p>}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {(() => {
                        const fine = Number(r.offFine) + Number(r.sopFineDeduction) + Number(r.sanctionDeduction);
                        return <span className={fine ? 'text-rose-700' : 'text-slate-500'}>{fine ? `−${rp(fine)}` : '-'}</span>;
                      })()}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={Number(r.kasbonDeduction) ? 'text-rose-700' : 'text-slate-500'}>
                        {Number(r.kasbonDeduction) ? `−${rp(r.kasbonDeduction)}` : '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {rp(r.netSalary)}
                      {hasAdjustment(r) && (
                        <p className="text-xs font-normal text-slate-500">ada penyesuaian</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-800">{rowTotals(r).outside ? rp(rowTotals(r).outside) : '-'}</td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => setViewing(r)} className="btn btn-ghost h-8 w-8 p-0" title="Lihat slip" aria-label={`Lihat slip ${r.employee.fullName}`}>
                          <Eye className="h-4 w-4" aria-hidden />
                        </button>
                        {r.status === 'DRAFT' && !isMine(r) && (
                          <>
                            <button type="button" onClick={() => setEditing(r)} className="btn btn-ghost h-8 w-8 p-0" title="Ubah" aria-label={`Ubah gaji ${r.employee.fullName}`}>
                              <Pencil className="h-4 w-4" aria-hidden />
                            </button>
                            <button type="button" onClick={() => setRemoving(r)} className="btn btn-ghost h-8 w-8 p-0 text-rose-700" title="Hapus dari periode ini" aria-label={`Hapus ${r.employee.fullName} dari gaji periode ini`}>
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {rows.length > 0 && (
        <p className="text-xs text-slate-500">
          {finalized
            ? `Difinalkan ${stampFmt.format(new Date(rows[0].finalizedAt!))}${paid ? ` · dibayar ${stampFmt.format(new Date(rows[0].paidAt!))}` : ''}.`
            : `Draf dihitung ${stampFmt.format(new Date(rows[0].updatedAt))}. Hitung ulang bila absen, jadwal, pengajuan atau kasbon berubah.`}{' '}
          Rumus lengkap ada di docs/payroll-rules.md.
        </p>
      )}

      {data && data.excluded.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="payroll-excluded">
          <h3 id="payroll-excluded" className="font-semibold text-slate-900">Dikeluarkan dari periode ini</h3>
          <p className="text-slate-600">Tidak ikut dihitung sampai dikembalikan.</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {data.excluded.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-slate-800">{x.fullName}</span>
                {!finalized && (
                  <button type="button" onClick={() => restore(x)} className="btn btn-secondary">
                    <RotateCcw className="h-4 w-4" aria-hidden /> Kembalikan
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      </>
      )}

      {viewing && data && <PayslipDialog row={viewing} outletName={data.outlet.name} onClose={() => setViewing(null)} />}
      {editing &&
        (editing.isOffice ? (
          <OfficeAdjustDialog<PayrollList>
            row={editing}
            onClose={() => setEditing(null)}
            onSaved={(list) => {
              setData(list);
              setNotice({ kind: 'ok', text: `Gaji ${editing.employee.fullName} diperbarui.` });
              setEditing(null);
            }}
          />
        ) : (
          <AdjustDialog<PayrollList>
            row={editing}
            onClose={() => setEditing(null)}
            onSaved={(list) => {
              setData(list);
              setNotice({ kind: 'ok', text: `Gaji ${editing.employee.fullName} diperbarui.` });
              setEditing(null);
            }}
          />
        ))}
      {removing && (
        <Dialog title={`Hapus ${removing.employee.fullName} dari gaji periode ini?`} onClose={() => setRemoving(null)}>
          <p className="text-slate-600">
            Gaji {rp(removing.netSalary)} dihapus dari draf dan karyawan ini tidak ikut saat dihitung ulang. Bisa dikembalikan dari
            daftar &quot;Dikeluarkan dari periode ini&quot; selama gaji belum final.
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setRemoving(null)} className="btn btn-ghost px-4">
              Batal
            </button>
            <button type="button" onClick={() => removeRow(removing)} className="btn btn-danger px-4">
              Hapus
            </button>
          </div>
        </Dialog>
      )}

      {confirm && (
        <Dialog
          title={confirm === 'finalize' ? 'Finalkan gaji periode ini?' : 'Tandai gaji sudah dibayar?'}
          onClose={() => setConfirm(null)}
        >
          <p className="text-slate-600">
            {confirm === 'finalize'
              ? `${rows.length} karyawan, total gaji bersih ${rp(totals.net)}. Setelah final, gaji tidak bisa dihitung ulang dan cicilan kasbon ${rp(totals.kasbon)} langsung dipotong dari sisa kasbon karyawan.`
              : `Total ${rp(totals.net)} untuk ${rows.length} karyawan akan ditandai sudah ditransfer.`}
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setConfirm(null)} className="btn btn-ghost px-4">
              Batal
            </button>
            <button
              type="button"
              onClick={() => run(confirm)}
              className="btn btn-primary px-4"
            >
              {confirm === 'finalize' ? 'Finalkan' : 'Tandai dibayar'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Rekap gaji semua cabang untuk bulan terpilih. */
function EstimateTable({ estimate }: { estimate: Estimate }) {
  const sum = (k: 'gross' | 'deductions' | 'kasbon' | 'net') => estimate.rows.reduce((n, r) => n + r[k], 0);
  return (
    <div>
      <div className="border-b border-slate-200 bg-amber-50 px-4 py-3 text-amber-900">
        <p className="font-medium">Perkiraan berjalan per {fmtDate(estimate.asOf)}, belum disimpan</p>
        <p className="text-sm">
          Dihitung dari absen, jadwal, pengajuan dan kasbon sampai hari ini; berubah setiap hari. Penyesuaian manual (lembur, BPJS, dll.) belum
          termasuk. Tekan &quot;Hitung draf&quot; untuk membuat draf gaji.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="table-head">
              <th scope="col" className="px-4 py-3">Karyawan</th>
              <th scope="col" className="px-3 py-3 text-right">Hadir</th>
              <th scope="col" className="px-3 py-3 text-right">Telat</th>
              <th scope="col" className="px-3 py-3 text-right">Mangkir</th>
              <th scope="col" className="px-3 py-3 text-right">Off</th>
              <th scope="col" className="px-3 py-3 text-right">Pendapatan</th>
              <th scope="col" className="px-3 py-3 text-right">Potongan</th>
              <th scope="col" className="px-3 py-3 text-right">Kasbon</th>
              <th scope="col" className="px-4 py-3 text-right">Perkiraan bersih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {estimate.rows.map((r) => (
              <tr key={r.employeeId}>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{r.fullName}</p>
                  {r.position && <p className="text-xs text-slate-500">{r.position}</p>}
                </td>
                <td className="px-3 py-3 text-right text-slate-700">{r.daysPresent}</td>
                <td className="px-3 py-3 text-right text-slate-700">{r.lateDays}</td>
                <td className={`px-3 py-3 text-right ${r.absentDays ? 'text-rose-700' : 'text-slate-700'}`}>{r.absentDays}</td>
                <td className="px-3 py-3 text-right text-slate-700">{r.offQuota === null ? '-' : `${r.offTaken}/${r.offQuota}`}</td>
                <td className="px-3 py-3 text-right text-slate-800">{rp(r.gross)}</td>
                <td className="px-3 py-3 text-right text-slate-800">
                  {rp(r.deductions)}
                  {r.fines > 0 && <p className="text-xs text-slate-500">denda {rp(r.fines)}</p>}
                </td>
                <td className="px-3 py-3 text-right text-slate-800">{r.kasbon ? rp(r.kasbon) : '-'}</td>
                <td className="px-4 py-3 text-right font-semibold text-slate-900">{rp(r.net)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50 font-medium tabular-nums">
              <th scope="row" colSpan={5} className="px-4 py-3 text-left">Total {estimate.rows.length} karyawan</th>
              <td className="px-3 py-3 text-right">{rp(sum('gross'))}</td>
              <td className="px-3 py-3 text-right">{rp(sum('deductions'))}</td>
              <td className="px-3 py-3 text-right">{rp(sum('kasbon'))}</td>
              <td className="px-4 py-3 text-right font-semibold">{rp(sum('net'))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function AllOutlets({ overview, loading, onOpen }: { overview: Overview | null; loading: boolean; onOpen: (id: string) => void }) {
  if (!overview) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white p-10 text-slate-500">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Memuat…
      </div>
    );
  }
  const t = overview.total;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Karyawan digaji', value: String(t.employees) },
          { label: 'Total pendapatan', value: rp(t.gross) },
          { label: 'Total potongan', value: rp(t.deductions) },
          { label: 'Cicilan kasbon', value: rp(t.kasbon) },
          { label: 'Total gaji bersih (transfer)', value: rp(t.net), strong: true },
          { label: 'Di luar gaji (bonus)', value: rp(t.outside) },
        ].map((c) => (
          <div key={c.label} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-slate-600">{c.label}</p>
            <p className={`mt-1 text-xl tabular-nums ${c.strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{c.value}</p>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="table-head">
              <th scope="col" className="px-4 py-3">Cabang</th>
              <th scope="col" className="px-3 py-3">Periode</th>
              <th scope="col" className="px-3 py-3 text-right">Karyawan</th>
              <th scope="col" className="px-3 py-3 text-right">Pendapatan</th>
              <th scope="col" className="px-3 py-3 text-right">Potongan</th>
              <th scope="col" className="px-3 py-3 text-right">Kasbon</th>
              <th scope="col" className="px-3 py-3 text-right">Gaji bersih</th>
              <th scope="col" className="px-3 py-3 text-right">Di luar gaji</th>
              <th scope="col" className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {overview.outlets.map((o) => {
              const [label, tone] = STATUS_LABEL[o.status];
              return (
                <tr key={o.outlet.id}>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => onOpen(o.outlet.id)} className="text-left font-medium text-slate-900 underline-offset-2 hover:underline">
                      {o.outlet.name}
                    </button>
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {fmtDate(o.period.start)} – {fmtDate(o.period.end)}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-700">{o.employees || '-'}</td>
                  <td className="px-3 py-3 text-right text-slate-800">{o.employees ? rp(o.gross) : '-'}</td>
                  <td className="px-3 py-3 text-right text-rose-700">{o.deductions ? `−${rp(o.deductions)}` : '-'}</td>
                  <td className="px-3 py-3 text-right text-rose-700">{o.kasbon ? `−${rp(o.kasbon)}` : '-'}</td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">{o.employees ? rp(o.net) : '-'}</td>
                  <td className="px-3 py-3 text-right text-slate-800">{o.outside ? rp(o.outside) : '-'}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${tone}`}>{label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 font-semibold text-slate-900">
              <td className="px-4 py-3" colSpan={2}>Total seluruh resto</td>
              <td className="px-3 py-3 text-right">{t.employees}</td>
              <td className="px-3 py-3 text-right">{rp(t.gross)}</td>
              <td className="px-3 py-3 text-right">{t.deductions ? `−${rp(t.deductions)}` : '-'}</td>
              <td className="px-3 py-3 text-right">{t.kasbon ? `−${rp(t.kasbon)}` : '-'}</td>
              <td className="px-3 py-3 text-right">{rp(t.net)}</td>
              <td className="px-3 py-3 text-right">{t.outside ? rp(t.outside) : '-'}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-slate-500">Tekan nama cabang untuk menghitung, memfinalkan, atau melihat rincian gajinya.</p>
    </>
  );
}
