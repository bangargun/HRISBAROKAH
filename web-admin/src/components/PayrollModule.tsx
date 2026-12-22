'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Calculator, CheckCircle2, ChevronDown, Download, Loader2, RotateCcw, Wallet } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { AdjustDialog, DEDUCTIONS, EARNINGS, OfficeAdjustDialog, PayrollRow, PayslipDialog, componentNote, hasAdjustment, rowTotals, saveBlob } from '@/components/PayrollRowDialogs';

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
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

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

/** Satu warna penuh per tahap; kuning terang hanya untuk yang harus dikerjakan. Urutannya juga urutan daftar. */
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

export default function PayrollModule() {
  const role = getSessionUser()?.role ?? '';
  const canMarkPaid = MARK_PAID_ROLES.includes(role);
  const canEdit = EDIT_ROLES.includes(role);
  const now = new Date();

  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // HP: rincian menggantikan daftar setelah cabang dipilih
  const [picked, setPicked] = useState(false);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<PayrollList | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [busy, setBusy] = useState<'generate' | 'finalize' | 'paid' | 'pdf' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<'finalize' | 'paid' | null>(null);
  const [viewing, setViewing] = useState<PayrollRow | null>(null);
  const [editing, setEditing] = useState<PayrollRow | null>(null);
  const [removing, setRemoving] = useState<PayrollRow | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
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
  }, [year, month]);

  /** Simpan rincian cabang sekaligus angkanya di daftar, jadi keduanya selalu sama. */
  const applyData = (d: PayrollList) => {
    setData(d);
    setBranches((all) => all && all.map((b) => (b.outlet.id === d.outlet.id ? summarize(d) : b)));
  };

  const list = [...(branches ?? [])].sort((a, b) => STAGE_ORDER.indexOf(stageOf(a)) - STAGE_ORDER.indexOf(stageOf(b)) || a.outlet.name.localeCompare(b.outlet.name));
  const branch = list.find((b) => b.outlet.id === selectedId) ?? list[0] ?? null;
  const outletId = branch?.outlet.id ?? '';
  const query = `outletId=${outletId}&year=${year}&month=${month}`;

  useEffect(() => {
    if (!outletId) return;
    // Dikunci supaya cabang yang dibuka tidak berganti saat urutan daftar berubah
    setSelectedId(outletId);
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

  const openBranch = (id: string | null) => {
    if (id) setSelectedId(id);
    setPicked(id !== null);
    setNotice(null);
    setOpenRow(null);
    if (window.matchMedia('(max-width: 1023px)').matches) requestAnimationFrame(() => rootRef.current?.scrollIntoView());
  };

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
      applyData(result);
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
  const total = list.reduce((t, b) => ({ net: t.net + b.net, employees: t.employees + b.employees }), { net: 0, employees: 0 });
  const stage = branch ? stageOf(branch) : 'NONE';
  const onYellow = stage === 'CLOSE';
  const outline = onYellow ? 'btn border border-ink/40 text-ink hover:bg-ink hover:text-white' : 'btn border border-white/50 text-white hover:bg-white hover:text-ink';
  const solid = onYellow ? 'btn btn-dark' : 'btn bg-white text-ink hover:bg-slate-100';
  const spin = <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;

  return (
    <div ref={rootRef} className="-m-4 text-sm sm:-m-6 lg:grid lg:h-[calc(100%+3rem)] lg:grid-cols-[21rem_minmax(0,1fr)]">
      <div className={`flex-col border-slate-200 bg-white lg:flex lg:min-h-0 lg:border-r ${picked ? 'hidden' : 'flex'}`}>
        <div className="space-y-3 border-b border-slate-200 p-4">
          <div className="flex gap-2">
            <select aria-label="Bulan" value={month} onChange={(e) => setMonth(Number(e.target.value))} disabled={busy !== null} className="input flex-1 font-medium">
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
            <select aria-label="Tahun" value={year} onChange={(e) => setYear(Number(e.target.value))} disabled={busy !== null} className="input w-auto font-medium">
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          {list.length > 0 && (
            <div>
              <p className="text-slate-600">Gaji bersih semua cabang</p>
              <p className="text-2xl font-bold tabular-nums tracking-tight text-slate-900">{rp(total.net)}</p>
              {total.net > 0 && (
                <div className="mt-2 flex h-2 gap-0.5" aria-hidden>
                  {list.filter((b) => b.net > 0).map((b) => (
                    <span key={b.outlet.id} className={STAGES[stageOf(b)].solid} style={{ flex: b.net }} />
                  ))}
                </div>
              )}
              <p className="mt-2 text-xs text-slate-600">{total.employees} karyawan di {list.length} cabang</p>
            </div>
          )}
        </div>
        {loadError ? (
          <p role="alert" className="alert-error m-4">{loadError}</p>
        ) : !branches ? (
          <p className="flex items-center justify-center gap-2 p-8 text-slate-600">{spin} Memuat…</p>
        ) : list.length === 0 ? (
          <p className="p-8 text-center text-slate-600">Belum ada cabang aktif.</p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-slate-200 lg:overflow-y-auto">
            {list.map((b) => {
              const on = b.outlet.id === outletId;
              return (
                <li key={b.outlet.id}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    disabled={busy !== null}
                    onClick={() => openBranch(b.outlet.id)}
                    className={`w-full px-4 py-3 text-left focus-visible:!-outline-offset-2 ${on ? 'lg:bg-ink' : 'hover:bg-slate-50'}`}
                  >
                    <span className={`block font-semibold text-slate-900 ${on ? 'lg:text-white' : ''}`}>{b.outlet.name}</span>
                    <span className="mt-1 flex items-center justify-between gap-3">
                      <span className={`text-xs text-slate-600 ${on ? 'lg:text-slate-300' : ''}`}>{fmtDate(b.period.start)} sampai {fmtDate(b.period.end)}</span>
                      <span className={`font-semibold tabular-nums text-slate-900 ${on ? 'lg:text-white' : ''}`}>{b.employees ? rp(b.net) : '-'}</span>
                    </span>
                    <span className={`mt-1.5 inline-block rounded px-1.5 py-0.5 text-xs font-medium ${STAGES[stageOf(b)].solid}`}>{STAGES[stageOf(b)].label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {branch && (
        <article key={outletId} aria-label={`Gaji ${branch.outlet.name}`} className={`min-w-0 bg-white lg:block lg:overflow-y-auto ${picked ? '' : 'hidden'}`}>
          <header className={`${STAGES[stage].solid} px-4 py-5 sm:px-8 sm:py-6`}>
            <button type="button" onClick={() => openBranch(null)} className={`btn -ml-3 mb-2 lg:hidden ${onYellow ? 'hover:bg-ink/10' : 'text-white hover:bg-white/15'}`}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Daftar cabang
            </button>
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
              <dl className="flex flex-wrap gap-x-8 gap-y-3">
                {[
                  ['Karyawan', String(branch.employees)],
                  ['Pendapatan', rp(branch.gross)],
                  ['Potongan', minus(branch.deductions)],
                  ['Kasbon', minus(branch.kasbon)],
                  ...(branch.outside ? [['Di luar gaji (bonus)', rp(branch.outside)]] : []),
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs">{k}</dt>
                    <dd className="text-base font-semibold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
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
            <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`mx-4 mt-4 sm:mx-8 ${notice.kind === 'error' ? 'alert-error' : 'alert-success'}`}>
              {notice.text}
            </p>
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
                    <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Gaji bersih</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {rows.map((r) => {
                    const t = rowTotals(r);
                    const open = openRow === r.id;
                    const editable = canEdit && r.status === 'DRAFT' && !isMine(r);
                    return (
                      <React.Fragment key={r.id}>
                        {/* Seluruh baris bisa ditekan; tombol pada nama melayani papan ketik dan pembaca layar */}
                        <tr onClick={() => setOpenRow(open ? null : r.id)} className={`cursor-pointer border-t border-slate-200 ${open ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
                          <td className="w-full py-2.5 pl-4 pr-2 sm:pl-8">
                            <button type="button" aria-expanded={open} className="flex items-start gap-2 text-left">
                              <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 ${open ? 'rotate-180' : ''}`} aria-hidden />
                              <span>
                                <span className="block font-semibold text-slate-900">{r.employee.fullName}</span>
                                <span className="block text-xs text-slate-600">{r.employee.position.title}</span>
                                <span className="block text-xs text-slate-600">Hadir {r.isOffice ? `${r.daysPresent} dari ${r.daysEmployed}` : r.daysPresent} hari</span>
                              </span>
                            </button>
                          </td>
                          <td className={WIDE}>{rp(r.basicSalary)}</td>
                          <td className={WIDE}>{rp(t.gross - Number(r.basicSalary))}</td>
                          <td className={`${WIDE} ${t.deductions ? 'text-rose-700' : 'text-slate-500'}`}>{minus(t.deductions)}</td>
                          <td className={`${WIDE} ${t.kasbon ? 'text-rose-700' : 'text-slate-500'}`}>{minus(t.kasbon)}</td>
                          <td className="whitespace-nowrap py-2.5 pl-2 pr-4 text-right text-base font-bold text-slate-900 sm:pr-8">
                            {rp(t.net)}
                            {hasAdjustment(r) && <span className="block text-xs font-normal text-slate-600">ada penyesuaian</span>}
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-slate-100">
                            <td colSpan={6} className="px-4 pb-5 sm:px-8">
                              <RowDetail row={r} />
                              <div className="mt-4 flex flex-wrap gap-2">
                                <button type="button" onClick={() => setViewing(r)} className="btn btn-secondary">Lihat slip</button>
                                {editable && <button type="button" onClick={() => setEditing(r)} className="btn btn-secondary">{r.isOffice ? 'Isi gaji' : 'Ubah'}</button>}
                                {editable && <button type="button" onClick={() => setRemoving(r)} className="btn btn-danger-outline">Keluarkan dari periode ini</button>}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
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
              {rows.filter((x) => !x.isOffice && x.daysPresent === 0).length} karyawan tercatat 0 hari hadir. Periksa dulu absen atau Isian Manual periode ini.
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

/** Kolom yang disembunyikan di layar sempit; angkanya tetap ada di rincian baris. */
const WIDE = 'hidden whitespace-nowrap px-2 text-right sm:table-cell lg:hidden xl:table-cell 2xl:px-3';

/** Komponen gaji satu karyawan: hanya yang ada isinya, dengan keterangan cara hitungnya. */
function RowDetail({ row }: { row: PayrollRow }) {
  const used = (list: typeof EARNINGS) => list.filter(([k]) => Number(row[k] ?? 0));
  const b = row.breakdown;
  const facts = [
    b?.hasRoster && `off ${b.offTaken} dari jatah ${b.offQuota}`,
    row.lateMinutes > 0 && `telat masuk ${row.lateMinutes} menit`,
    row.breakLateMinutes > 0 && `telat istirahat ${row.breakLateMinutes} menit`,
    row.unpaidLeaveDays > 0 && `${row.unpaidLeaveDays} hari izin tidak dibayar`,
    row.absentDays > 0 && `${row.absentDays} hari mangkir`,
    row.kpiScore !== null && `KPI ${row.kpiScore}${row.kpiGrade ? ` (${row.kpiGrade})` : ', belum lengkap'}`,
  ].filter(Boolean);
  const group = (title: string, items: typeof EARNINGS, less: boolean) => (
    <div>
      <h3 className="border-b border-slate-400 pb-1 font-semibold text-slate-900">{title}</h3>
      {items.length === 0 && <p className="py-1.5 text-slate-600">Tidak ada</p>}
      <dl>
        {items.map(([k, label]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-slate-200 py-1.5">
            <dt>
              {label}
              {componentNote(row, k) && <span className="block text-xs text-slate-600">{componentNote(row, k)}</span>}
            </dt>
            <dd className={`whitespace-nowrap font-medium ${less ? 'text-rose-700' : 'text-slate-900'}`}>{less ? minus(Number(row[k])) : rp(Number(row[k]))}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  return (
    <div className="border-t border-slate-300 pt-3">
      {facts.length > 0 && <p className="mb-3 text-slate-700 first-letter:uppercase">{facts.join(', ')}</p>}
      <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
        {group('Pendapatan', used(EARNINGS), false)}
        {group('Potongan', used(DEDUCTIONS), true)}
      </div>
      {rowTotals(row).outside > 0 && <p className="mt-3">Di luar gaji (bonus): <span className="font-medium text-slate-900">{rp(rowTotals(row).outside)}</span></p>}
    </div>
  );
}
