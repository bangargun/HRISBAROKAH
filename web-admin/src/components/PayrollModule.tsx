'use client';

import React, { useEffect, useState } from 'react';
import { Calculator, CheckCircle2, Download, Loader2, Pencil, RefreshCw, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { PeekCard, usePeek } from '@/components/Peek';
import PeriodPicker, { monthName } from '@/components/PeriodPicker';
import { MONTHS, runningMonth, shiftMonth, type PayFilterProps } from '@/lib/payFilter';
import { AdjustDialog, OfficeAdjustDialog, PayrollRow, PayslipDialog, SlipBody, hasAdjustment, rowTotals, saveBlob } from '@/components/PayrollRowDialogs';

interface PayrollList {
  outlet: { id: string; name: string; payrollCutoffDay: number };
  period: { start: string; end: string };
  rows: PayrollRow[];
  excluded: { id: string; employeeId: string; fullName: string; createdAt: string }[];
  skipped?: string[];
}

// Sama dengan @Roles di backend payroll.controller.ts
const MARK_PAID_ROLES = ['SUPER_ADMIN', 'FINANCE_ADMIN'];
// Supervisor hanya melihat
const EDIT_ROLES = ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN'];

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const stampFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const rp = (v: string | number) => rupiah.format(Number(v));

interface Branch {
  outlet: { id: string; name: string };
  period: { start: string; end: string };
  status: 'NONE' | 'DRAFT' | 'FINALIZED' | 'PAID';
  employees: number;
  gross: number;
  deductions: number;
  kasbon: number;
  net: number;
  outside: number;
}
const fmtDate = (ymd: string) => dateFmt.format(new Date(`${ymd}T00:00:00Z`));
const minus = (v: number) => (v ? `−${rp(v)}` : '-');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Satu warna penuh per tahap; kuning terang hanya untuk yang harus dikerjakan. Urutannya juga urutan di rekap semua outlet. */
const STAGES = {
  CLOSE: { label: 'Perlu difinalkan', solid: 'bg-yellow-300 text-ink', note: 'sudah tutup buku' },
  FINALIZED: { label: 'Siap ditransfer', solid: 'bg-violet-800 text-white', note: 'sudah final' },
  RUNNING: { label: 'Masih berjalan', solid: 'bg-blue-800 text-white', note: 'angka masih berubah' },
  NONE: { label: 'Belum dihitung', solid: 'bg-slate-700 text-white', note: 'belum ada gaji' },
  PAID: { label: 'Sudah dibayar', solid: 'bg-emerald-800 text-white', note: 'sudah ditransfer' },
};
type Stage = keyof typeof STAGES;
const STAGE_ORDER = Object.keys(STAGES) as Stage[];
const stageOf = (b: Branch): Stage => (b.status === 'DRAFT' ? (b.period.end < today() ? 'CLOSE' : 'RUNNING') : b.status);

/** Jumlah gaji dan status satu cabang dari rincian barisnya (sama dengan overview di backend). */
function summarize(data: PayrollList): Branch {
  const sum = { employees: data.rows.length, gross: 0, deductions: 0, kasbon: 0, net: 0, outside: 0 };
  for (const row of data.rows) {
    const t = rowTotals(row);
    sum.gross += t.gross;
    sum.deductions += t.deductions;
    sum.kasbon += t.kasbon;
    sum.net += t.net;
    sum.outside += t.outside;
  }
  const status = !data.rows.length ? 'NONE' : data.rows.some((x) => x.status === 'DRAFT') ? 'DRAFT' : data.rows.every((x) => x.isPaid) ? 'PAID' : 'FINALIZED';
  return { outlet: data.outlet, period: data.period, status, ...sum };
}

export default function PayrollModule({ filter, onFilter }: PayFilterProps) {
  const role = getSessionUser()?.role ?? '';
  const canMarkPaid = MARK_PAID_ROLES.includes(role);
  const canEdit = EDIT_ROLES.includes(role);

  const [branches, setBranches] = useState<Branch[] | null>(null);
  // Bulan yang belum dipilih = periode berjalan, sama dengan tab Kehadiran
  const [cutoffs, setCutoffs] = useState<{ id: string; payrollCutoffDay: number }[] | null>(null);
  useEffect(() => {
    apiFetch<{ id: string; payrollCutoffDay: number }[]>('/outlets').then(setCutoffs).catch(() => setCutoffs([]));
  }, []);
  const cutoff = (cutoffs?.find((o) => o.id === filter.outletId) ?? cutoffs?.[0])?.payrollCutoffDay ?? 31;
  const running = runningMonth(today(), cutoff);
  const period = filter.month ?? running;
  const ready = filter.month !== null || cutoffs !== null;
  // Kosong = semua outlet
  const selectedId = filter.outletId;
  const [year, month] = period.split('-').map(Number);
  const setPeriod = (m: string) => {
    onFilter({ month: m });
    setNotice(null);
  };
  // Outlet yang gaji periode sebelumnya sudah tutup buku tetapi belum difinalkan
  const previous = shiftMonth(running, -1);
  const [unclosed, setUnclosed] = useState<string[]>([]);
  const [data, setData] = useState<PayrollList | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Pratinjau slip di samping nama yang disorot
  const peekApi = usePeek({ width: 680, min: 420 });
  const { peek, enter: enterName, leave: leavePeek, close: closePeek } = peekApi;
  const [reloading, setReloading] = useState<string | null>(null);
  const [busy, setBusy] = useState<'generate' | 'finalize' | 'paid' | 'pdf' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<'finalize' | 'paid' | null>(null);
  const [viewing, setViewing] = useState<PayrollRow | null>(null);
  const [editing, setEditing] = useState<PayrollRow | null>(null);
  const [removing, setRemoving] = useState<PayrollRow | null>(null);

  useEffect(() => {
    if (!ready) return;
    let stale = false;
    setBranches(null);
    setData(null);
    setLoadError(null);
    apiFetch<{ outlets: Branch[] }>(`/payroll/overview?year=${year}&month=${month}`)
      .then((o) => !stale && setBranches(o.outlets))
      .catch((e) => !stale && setLoadError((e as Error).message));
    return () => {
      stale = true;
    };
  }, [year, month, ready]);

  useEffect(() => {
    if (!ready || period !== running) return;
    const [y, m] = previous.split('-');
    apiFetch<{ outlets: Branch[] }>(`/payroll/overview?year=${y}&month=${Number(m)}`)
      .then((o) => setUnclosed(o.outlets.filter((b) => stageOf(b) === 'CLOSE').map((b) => b.outlet.id)))
      .catch(() => setUnclosed([]));
  }, [ready, period, running, previous]);

  /** Simpan rincian cabang sekaligus angkanya di rekap, jadi keduanya selalu sama. */
  const applyData = (d: PayrollList) => {
    setData(d);
    setBranches((all) => all && all.map((b) => (b.outlet.id === d.outlet.id ? summarize(d) : b)));
  };

  const list = [...(branches ?? [])].sort((a, b) => a.outlet.name.localeCompare(b.outlet.name));
  const branch = list.length === 1 ? list[0] : list.find((b) => b.outlet.id === selectedId) ?? null;
  const outletId = branch?.outlet.id ?? '';
  const query = `outletId=${outletId}&year=${year}&month=${month}`;

  useEffect(() => {
    if (!outletId) return;
    let stale = false;
    setData(null);
    setDetailError(null);
    apiFetch<PayrollList>(`/payroll?${query}`)
      .then((d) => !stale && applyData(d))
      .catch((e) => !stale && setDetailError((e as Error).message));
    return () => {
      stale = true;
    };
  }, [outletId, query]);

  const openBranch = (id: string) => {
    onFilter({ outletId: id });
    setNotice(null);
    closePeek();
  };

  // Kabar berhasil menutup sebagian daftar saat digeser, jadi hilang sendiri; pesan gagal tetap tampil
  useEffect(() => {
    if (notice?.kind !== 'ok') return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const rows = data?.rows ?? [];
  const hasDraft = rows.some((r) => r.status === 'DRAFT');
  // Gaji sendiri tidak boleh diubah, dikeluarkan, atau difinalkan sendiri (kecuali Super Admin), sama dengan backend
  const myId = getSessionUser()?.id;
  const isMine = (r: PayrollRow) => role !== 'SUPER_ADMIN' && Boolean(myId) && r.employee.userId === myId;
  const ownDraft = rows.some((r) => r.status === 'DRAFT' && isMine(r));
  const finalized = rows.length > 0 && !hasDraft;
  const paid = finalized && rows.every((r) => r.isPaid);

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
      applyData(await apiFetch<PayrollList>(`/payroll/${r.id}`, { method: 'DELETE' }));
      setNotice({ kind: 'ok', text: `${r.employee.fullName} dikeluarkan dari gaji periode ini.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  }

  async function restore(x: PayrollList['excluded'][number]) {
    setNotice(null);
    try {
      applyData(await apiFetch<PayrollList>(`/payroll/exclusions/${x.id}/restore`, { method: 'POST' }));
      setNotice({ kind: 'ok', text: `${x.fullName} dikembalikan ke gaji periode ini.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  }

  async function run(action: 'generate' | 'finalize' | 'paid', only?: PayrollRow) {
    setConfirm(null);
    closePeek();
    setBusy(action);
    setReloading(only?.id ?? null);
    setNotice(null);
    const path = action === 'generate' ? 'generate' : action === 'finalize' ? 'finalize' : 'mark-paid';
    try {
      const result = await apiFetch<PayrollList>(`/payroll/${path}`, {
        method: 'POST',
        body: JSON.stringify({ outletId, year, month }),
      });
      applyData(result);
      const fresh = only && result.rows.find((x) => x.employee.userId === only.employee.userId);
      const skipped = result.skipped?.length ? ` ${result.skipped.length} karyawan dilewati karena gajinya sudah final di cabang lain.` : '';
      setNotice({
        kind: 'ok',
        text:
          fresh
            ? Number(fresh.netSalary) === Number(only.netSalary)
              ? `Gaji ${fresh.employee.fullName} sudah dihitung ulang, angkanya tetap ${rp(fresh.netSalary)}.`
              : `Gaji ${fresh.employee.fullName} dihitung ulang: dari ${rp(only.netSalary)} menjadi ${rp(fresh.netSalary)}.`
            : action === 'generate'
            ? `Draf gaji ${result.rows.length} karyawan dihitung.${skipped}`
            : action === 'finalize'
              ? 'Gaji periode ini sudah final. Cicilan kasbon telah dicatat.'
              : 'Gaji periode ini ditandai sudah dibayar.',
      });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
      setReloading(null);
    }
  }

  const peekRow = peek && rows.find((r) => r.id === peek.id);
  const editable = (r: PayrollRow) => canEdit && r.status === 'DRAFT' && !isMine(r);
  const actionsFor = (r: PayrollRow) =>
    [
      { label: r.isOffice ? 'Isi gaji' : 'Ubah gaji', Icon: Pencil, act: () => setEditing(r), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      { label: 'Keluarkan dari periode ini', Icon: Trash2, act: () => setRemoving(r), tone: 'hover:bg-rose-100 hover:text-rose-700' },
      { label: 'Hitung ulang', Icon: RefreshCw, act: () => run('generate', r), tone: 'hover:bg-slate-200 hover:text-slate-900' },
    ].map(({ label, Icon, act, tone }) => (
      <button
        key={label}
        type="button"
        title={label}
        aria-label={`${label}: ${r.employee.fullName}`}
        disabled={busy !== null}
        onClick={(e) => {
          e.stopPropagation();
          closePeek();
          act();
        }}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 disabled:opacity-50 sm:h-9 sm:w-9 ${tone}`}
      >
        <Icon className={`h-4 w-4 ${Icon === RefreshCw && reloading === r.id ? 'animate-spin' : ''}`} aria-hidden />
      </button>
    ));

  const waiting = period === running ? unclosed.filter((id) => !outletId || id === outletId).length : 0;
  const total = { employees: 0, gross: 0, deductions: 0, kasbon: 0, net: 0, outside: 0 };
  for (const b of list) for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += b[k];
  const stage = branch ? stageOf(branch) : 'NONE';
  const noAttendance = stage === 'CLOSE' && rows.length > 0 && rows.every((r) => !r.isOffice && r.daysPresent === 0);
  const onYellow = stage === 'CLOSE';
  const outline = onYellow ? 'btn border border-ink/40 text-ink hover:bg-ink hover:text-white' : 'btn border border-white/50 text-white hover:bg-white hover:text-ink';
  const solid = onYellow ? 'btn btn-dark' : 'btn bg-white text-ink hover:bg-slate-100';
  const spin = <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;

  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className="shrink-0 border-b border-slate-200 bg-white">
        <div className="flex flex-wrap gap-2 px-4 py-4 sm:px-8">
          <PeriodPicker value={period} running={ready ? running : null} cutoff={!filter.outletId && cutoffs?.some((o) => o.payrollCutoffDay !== cutoff) ? null : cutoff} disabled={busy !== null} onChange={setPeriod} />
          {list.length > 1 && (
            <select aria-label="Outlet" value={selectedId} onChange={(e) => openBranch(e.target.value)} disabled={busy !== null} className="input font-medium sm:w-auto sm:min-w-[20rem]">
              <option value="">Semua outlet</option>
              {list.map((b) => (
                <option key={b.outlet.id} value={b.outlet.id}>{b.outlet.name}</option>
              ))}
            </select>
          )}
        </div>
        {loadError ? (
          <p role="alert" className="alert-error m-4 sm:mx-8">{loadError}</p>
        ) : !branches ? (
          <p className="flex items-center justify-center gap-2 p-8 text-slate-600">{spin} Memuat…</p>
        ) : list.length === 0 ? (
          <p className="p-8 text-center text-slate-600">Belum ada cabang aktif.</p>
        ) : waiting > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">
            <p>Gaji {monthName(previous)} belum difinalkan{outletId ? '' : `: ${waiting} outlet`}.</p>
            <button type="button" onClick={() => setPeriod(previous)} className="btn btn-sm btn-dark">Buka gaji {monthName(previous)}</button>
          </div>
        ) : null}
      </div>

      {!branch && list.length > 0 && (
        <article aria-label="Gaji semua outlet" className="min-w-0 bg-white lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <header className="bg-ink px-4 py-5 text-white sm:px-8 sm:py-6">
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Semua outlet</h2>
                <p className="mt-1">Gaji {MONTHS[month - 1]} {year}, {list.length} outlet</p>
              </div>
              <div className="sm:text-right">
                <p>Gaji bersih</p>
                <p className="text-3xl font-bold tabular-nums tracking-tight">{rp(total.net)}</p>
              </div>
            </div>
            <div className="mt-5">
              <Figures sum={total} />
            </div>
          </header>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-ink text-xs text-slate-600">
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Outlet</th>
                {['Karyawan', 'Pendapatan', 'Potongan', 'Kasbon'].map((h) => (
                  <th key={h} scope="col" className={`${WIDE} py-3 font-medium`}>{h}</th>
                ))}
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Gaji bersih</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {/* Yang perlu dikerjakan di atas */}
              {[...list].sort((a, b) => STAGE_ORDER.indexOf(stageOf(a)) - STAGE_ORDER.indexOf(stageOf(b))).map((b) => (
                <tr key={b.outlet.id} onClick={() => openBranch(b.outlet.id)} className="cursor-pointer border-t border-slate-200 hover:bg-slate-50">
                  <td className="w-full py-3 pl-4 pr-2 sm:pl-8">
                    <button type="button" className="text-left">
                      <span className="block font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4">{b.outlet.name}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                        <span className={`rounded px-1.5 py-0.5 font-medium ${STAGES[stageOf(b)].solid}`}>{STAGES[stageOf(b)].label}</span>
                        {fmtDate(b.period.start)} sampai {fmtDate(b.period.end)}
                      </span>
                    </button>
                  </td>
                  <td className={WIDE}>{b.employees || '-'}</td>
                  <td className={WIDE}>{b.employees ? rp(b.gross) : '-'}</td>
                  <td className={`${WIDE} ${b.deductions ? 'text-rose-700' : 'text-slate-500'}`}>{minus(b.deductions)}</td>
                  <td className={`${WIDE} ${b.kasbon ? 'text-rose-700' : 'text-slate-500'}`}>{minus(b.kasbon)}</td>
                  <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right text-base font-bold text-slate-900 sm:pr-8">{b.employees ? rp(b.net) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}

      {branch && (
        <article key={outletId} aria-label={`Gaji ${branch.outlet.name}`} onScroll={closePeek} className="min-w-0 bg-white lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <header className={`${STAGES[stage].solid} px-4 py-5 sm:px-8 sm:py-6`}>
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
              <div className="min-w-0 flex-1 basis-64">
                <h2 className="text-balance text-2xl font-bold tracking-tight">{branch.outlet.name}</h2>
                <p className="mt-1">
                  Periode {fmtDate(branch.period.start)} sampai {fmtDate(branch.period.end)} {branch.period.end.slice(0, 4)}, {STAGES[stage].note}
                </p>
              </div>
              <div className="sm:text-right">
                <p>Gaji bersih</p>
                <p className="text-3xl font-bold tabular-nums tracking-tight">{rp(branch.net)}</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
              <Figures sum={branch} />
              {data && (
                <div className="flex flex-wrap gap-2">
                  {canEdit && !finalized && (
                    <button type="button" onClick={() => run('generate')} disabled={busy !== null} className={outline}>
                      {busy === 'generate' ? spin : <Calculator className="h-4 w-4" aria-hidden />} Hitung ulang
                    </button>
                  )}
                  {rows.length > 0 && (
                    <button type="button" onClick={downloadAll} disabled={busy !== null} className={outline}>
                      {busy === 'pdf' ? spin : <Download className="h-4 w-4" aria-hidden />} Unduh semua slip
                    </button>
                  )}
                  {canEdit && hasDraft && (
                    <button
                      type="button"
                      onClick={() => setConfirm('finalize')}
                      disabled={busy !== null || ownDraft}
                      title={ownDraft ? 'Periode ini berisi gaji Anda sendiri; minta admin lain memfinalkannya' : undefined}
                      className={onYellow ? solid : outline}
                    >
                      {busy === 'finalize' ? spin : <CheckCircle2 className="h-4 w-4" aria-hidden />} Finalkan
                    </button>
                  )}
                  {finalized && !paid && canMarkPaid && (
                    <button type="button" onClick={() => setConfirm('paid')} disabled={busy !== null} className={solid}>
                      {busy === 'paid' ? spin : <Wallet className="h-4 w-4" aria-hidden />} Tandai sudah dibayar
                    </button>
                  )}
                </div>
              )}
            </div>
          </header>

          {notice && (
            <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`sticky top-2 z-10 mx-4 mt-4 sm:mx-8 ${notice.kind === 'error' ? 'alert-error' : 'alert-success'}`}>
              {notice.text}
            </p>
          )}

          {noAttendance && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-yellow-50 px-4 py-3 text-ink sm:px-8">
              <p className="max-w-3xl">
                <b>Belum ada kehadiran tercatat di periode ini</b>, jadi uang makan dan lembur masih Rp 0. Isi hari hadirnya di tab Kehadiran. Kehadiran setelah {fmtDate(branch.period.end)} dihitung di gaji {monthName(shiftMonth(period, 1))}.
              </p>
              <button type="button" onClick={() => setPeriod(shiftMonth(period, 1))} className="btn btn-sm btn-secondary">Lihat gaji {monthName(shiftMonth(period, 1))}</button>
            </div>
          )}

          {detailError ? (
            <p role="alert" className="alert-error m-4 sm:mx-8">{detailError}</p>
          ) : !data ? (
            <p className="flex items-center justify-center gap-2 p-10 text-slate-600">{spin} Memuat…</p>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center text-slate-600">
              <p className="font-medium text-slate-800">Belum ada gaji untuk periode ini.</p>
              <p className="mt-1">Rekap berjalan muncul otomatis begitu periode dimulai, dihitung dari absen, jadwal, pengajuan dan kasbon. Khusus kantor, tekan Hitung ulang.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-ink text-xs text-slate-600">
                    <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Karyawan</th>
                    {['Gaji pokok', 'Tunjangan', 'Potongan', 'Kasbon'].map((h) => (
                      <th key={h} scope="col" className={`${WIDE} py-3 font-medium`}>{h}</th>
                    ))}
                    <th scope="col" className={`py-3 pl-2 pr-4 text-right font-medium ${rows.some(editable) ? '' : 'sm:pr-8'}`}>Gaji bersih</th>
                    {rows.some(editable) && <th scope="col" className="hidden py-3 pl-2 pr-8 text-right font-medium sm:table-cell">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {rows.map((r) => {
                    const t = rowTotals(r);
                    return (
                      // Seluruh baris bisa ditekan; tombol pada nama melayani papan ketik dan pembaca layar
                      <tr
                        key={r.id}
                        onClick={() => {
                          closePeek();
                          setViewing(r);
                        }}
                        className={`cursor-pointer border-t border-slate-200 ${peek?.id === r.id ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                      >
                        <td className="w-full py-2.5 pl-4 pr-2 sm:pl-8">
                          <button type="button" aria-haspopup="dialog" onPointerEnter={(e) => enterName(e, r.id)} onPointerLeave={leavePeek} className="group text-left">
                            <span className="block font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 group-hover:decoration-slate-900">{r.employee.fullName}</span>
                            <span className="mt-0.5 block text-xs text-slate-600">{r.employee.position.title}</span>
                            <span className="block text-xs text-slate-600">Hadir {r.isOffice ? `${r.daysPresent} dari ${r.daysEmployed}` : r.daysPresent} hari</span>
                          </button>
                          {editable(r) && <div className="-ml-3 flex sm:hidden">{actionsFor(r)}</div>}
                        </td>
                        <td className={WIDE}>{rp(r.basicSalary)}</td>
                        <td className={WIDE}>{rp(t.gross - Number(r.basicSalary))}</td>
                        <td className={`${WIDE} ${t.deductions ? 'text-rose-700' : 'text-slate-500'}`}>{minus(t.deductions)}</td>
                        <td className={`${WIDE} ${t.kasbon ? 'text-rose-700' : 'text-slate-500'}`}>{minus(t.kasbon)}</td>
                        <td className={`whitespace-nowrap py-2.5 pl-2 pr-4 text-right text-base font-bold text-slate-900 ${rows.some(editable) ? '' : 'sm:pr-8'}`}>
                          {rp(t.net)}
                          {hasAdjustment(r) && <span className="block text-xs font-normal text-slate-600">ada penyesuaian</span>}
                        </td>
                        {rows.some(editable) && (
                          <td data-actions className="hidden whitespace-nowrap py-2.5 pl-2 pr-6 text-right sm:table-cell">{editable(r) && actionsFor(r)}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {rows.length > 0 && (
            <p className="border-t border-slate-200 px-4 py-4 text-xs text-slate-600 sm:px-8">
              {finalized
                ? `Difinalkan ${stampFmt.format(new Date(rows[0].finalizedAt!))}${paid ? `, dibayar ${stampFmt.format(new Date(rows[0].paidAt!))}` : ''}.`
                : rows[0].isOffice
                  ? `Terakhir dihitung ${stampFmt.format(new Date(rows[0].updatedAt))}.`
                  : `Dihitung ulang otomatis setiap halaman dibuka, terakhir ${stampFmt.format(new Date(rows[0].updatedAt))}. Isian manual HR tetap tersimpan.`}{' '}
              Absen setelah {fmtDate(branch.period.end)} masuk ke gaji bulan berikutnya.
            </p>
          )}

          {data && data.excluded.length > 0 && (
            <section className="mx-4 mb-6 border-t-2 border-ink pt-3 sm:mx-8" aria-labelledby="payroll-excluded">
              <h3 id="payroll-excluded" className="font-semibold text-slate-900">Dikeluarkan dari periode ini</h3>
              <p className="text-slate-600">Tidak ikut dihitung sampai dikembalikan.</p>
              <ul className="mt-2 divide-y divide-slate-200">
                {data.excluded.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="text-slate-800">{x.fullName}</span>
                    {canEdit && !finalized && (
                      <button type="button" onClick={() => restore(x)} className="btn btn-secondary">
                        <RotateCcw className="h-4 w-4" aria-hidden /> Kembalikan
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      )}

      {peekRow && data && (
        <PeekCard api={peekApi} className="space-y-3 px-5 pb-5">
          <SlipBody row={peekRow} outletName={data.outlet.name} />
        </PeekCard>
      )}

      {viewing && data && <PayslipDialog row={viewing} outletName={data.outlet.name} onClose={() => setViewing(null)} />}
      {editing &&
        (editing.isOffice ? (
          <OfficeAdjustDialog<PayrollList>
            row={editing}
            onClose={() => setEditing(null)}
            onSaved={(list) => {
              applyData(list);
              setNotice({ kind: 'ok', text: `Gaji ${editing.employee.fullName} diperbarui.` });
              setEditing(null);
            }}
          />
        ) : (
          <AdjustDialog<PayrollList>
            row={editing}
            onClose={() => setEditing(null)}
            onSaved={(list) => {
              applyData(list);
              setNotice({ kind: 'ok', text: `Gaji ${editing.employee.fullName} diperbarui.` });
              setEditing(null);
            }}
          />
        ))}
      {removing && (
        <Dialog title={`Keluarkan ${removing.employee.fullName} dari gaji periode ini?`} onClose={() => setRemoving(null)}>
          <p className="text-slate-600">
            Gaji {rp(removing.netSalary)} dihapus dari draf dan karyawan ini tidak ikut saat dihitung ulang. Bisa dikembalikan dari
            daftar &quot;Dikeluarkan dari periode ini&quot; selama gaji belum final.
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setRemoving(null)} className="btn btn-ghost px-4">
              Batal
            </button>
            <button type="button" onClick={() => removeRow(removing)} className="btn btn-danger px-4">
              Keluarkan
            </button>
          </div>
        </Dialog>
      )}

      {confirm && branch && (
        <Dialog
          title={confirm === 'finalize' ? 'Finalkan gaji periode ini?' : 'Tandai gaji sudah dibayar?'}
          onClose={() => setConfirm(null)}
        >
          <p className="text-slate-600">
            {confirm === 'finalize'
              ? `${rows.length} karyawan, total gaji bersih ${rp(branch.net)}. Setelah final, gaji tidak bisa dihitung ulang dan cicilan kasbon ${rp(branch.kasbon)} langsung dipotong dari sisa kasbon karyawan.`
              : `Total ${rp(branch.net)} untuk ${rows.length} karyawan akan ditandai sudah ditransfer.`}
          </p>
          {confirm === 'finalize' && rows.some((x) => !x.isOffice && x.daysPresent === 0) && (
            <p className="alert-error">
              {rows.filter((x) => !x.isOffice && x.daysPresent === 0).length} karyawan tercatat 0 hari hadir. Periksa dulu periode ini di tab Kehadiran.
            </p>
          )}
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

function Figures({ sum }: { sum: Pick<Branch, 'employees' | 'gross' | 'deductions' | 'kasbon' | 'outside'> }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {[
        ['Karyawan', String(sum.employees)],
        ['Pendapatan', rp(sum.gross)],
        ['Potongan', minus(sum.deductions)],
        ['Kasbon', minus(sum.kasbon)],
        ...(sum.outside ? [['Di luar gaji (bonus)', rp(sum.outside)]] : []),
      ].map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs">{k}</dt>
          <dd className="text-base font-semibold tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Kolom yang disembunyikan di layar sempit; angkanya tetap ada di rincian baris. */
const WIDE = 'hidden whitespace-nowrap px-2 text-right sm:table-cell xl:px-3';
