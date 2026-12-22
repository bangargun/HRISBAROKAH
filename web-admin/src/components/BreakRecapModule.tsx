'use client';

import { todayYmd } from '@/lib/ymd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';

interface OutletOption {
  id: string;
  name: string;
}

interface RecapRow {
  // null = dari Isian Manual (diubah di Penggajian → Kehadiran)
  breakId: string | null;
  attendanceId: string | null;
  manual?: boolean;
  employeeId: string;
  fullName: string;
  position: string;
  date: string;
  session: string | null;
  start: string;
  end: string | null;
  countedUntil: string | null;
  minutes: number;
  lateMinutes: number;
  tolerated: number;
  charged: number;
  autoStarted: boolean;
  outsideRoster: boolean;
  edited: { at: string; by: string | null; note: string | null } | null;
}

interface RecapSummary {
  employeeId: string;
  fullName: string;
  position: string;
  days: number;
  lateMinutes: number;
  tolerated: number;
  charged: number;
  penalty: number;
  autoStarted: number;
  breaks: number;
  onTime: number;
  avgMinutes: number;
  toleranceLeft: number;
}

interface SkipRow {
  employeeId: string;
  fullName: string;
  date: string;
  hours: number;
  amount: number;
  orderedByName: string | null;
  paidAt: string | null;
  paidByName: string | null;
  manual: boolean;
}

// Di bawah ini ketepatan ditandai merah
const ON_TIME_TARGET = 80;
const pctOf = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 100);

interface Recap {
  outlet: { id: string; name: string; breakLimitMins: number };
  period: { start: string; end: string };
  rules: { dailyTolerance: number; monthlyTolerance: number; penaltyPerMinute: number };
  rows: RecapRow[];
  summary: RecapSummary[];
  skips?: SkipRow[];
}

// Sama dengan @Roles BreakRecapController: yang boleh mengubah
const EDITORS = ['SUPER_ADMIN', 'HR_ADMIN'];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = (ymd: string) => dayFmt.format(new Date(`${ymd}T00:00:00Z`));
const todayWib = todayYmd;

/** Rekap istirahat per cabang dan periode gaji; HR bisa mengubah dan menambah istirahat. */
export default function BreakRecapModule({ fixed }: { /** Dibuka dari Kehadiran: outlet dan periode (YYYY-MM) mengikuti tabel itu */ fixed?: { outletId: string; month: string; employeeId?: string } }) {
  const role = getSessionUser()?.role ?? '';
  const canEdit = EDITORS.includes(role);
  const now = new Date();
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [outletId, setOutletId] = useState(fixed?.outletId ?? '');
  const [year, setYear] = useState(fixed ? Number(fixed.month.slice(0, 4)) : now.getFullYear());
  const [month, setMonth] = useState(fixed ? Number(fixed.month.slice(5)) : now.getMonth() + 1);
  const [data, setData] = useState<Recap | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'days' | 'crew'>(fixed && !fixed.employeeId ? 'crew' : 'days');
  const [crewFilter, setCrewFilter] = useState(fixed?.employeeId ?? 'ALL');
  const [editing, setEditing] = useState<RecapRow | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (fixed) return;
    apiFetch<OutletOption[]>('/outlets')
      .then((list) => {
        setOutlets(list);
        setOutletId((c) => c || list[0]?.id || '');
      })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<Recap>(`/break-recap?outletId=${outletId}&year=${year}&month=${month}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [outletId, year, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => crewFilter === 'ALL' || r.employeeId === crewFilter), [data, crewFilter]);
  const totals = useMemo(
    () => (data?.summary ?? []).reduce((t, s) => ({ late: t.late + s.lateMinutes, charged: t.charged + s.charged, penalty: t.penalty + s.penalty }), { late: 0, charged: 0, penalty: 0 }),
    [data],
  );
  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];

  return (
    <div className="space-y-4 text-sm">
      <div className={`flex flex-wrap items-center gap-2 ${fixed ? '' : 'card p-4'}`}>
        {!fixed && <>
        <label className="sr-only" htmlFor="br-outlet">Cabang</label>
        <select id="br-outlet" value={outletId} onChange={(e) => { setOutletId(e.target.value); setCrewFilter('ALL'); }} className="input w-auto font-medium">
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="br-month">Bulan</label>
        <select id="br-month" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="input w-auto">
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>{m}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="br-year">Tahun</label>
        <select id="br-year" value={year} onChange={(e) => setYear(Number(e.target.value))} className="input w-auto">
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        </>}
        {data && (
          <span className="text-slate-600">
            Periode {fmtDay(data.period.start)} – {fmtDay(data.period.end)} · istirahat {data.outlet.breakLimitMins} menit · toleransi{' '}
            {data.rules.dailyTolerance} menit/hari, {data.rules.monthlyTolerance} menit/periode
          </span>
        )}
        {canEdit && (
          <button type="button" onClick={() => setEditing('new')} disabled={!outletId} className="btn btn-secondary ml-auto">
            <Plus className="h-4 w-4" aria-hidden /> Tambah istirahat
          </button>
        )}
      </div>

      {notice && <p role="status" className="alert-success">{notice}</p>}
      {error && <p role="alert" className="alert-error">{error}</p>}

      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ['Istirahat tercatat', String(data.rows.length)],
            [
              'Ketepatan cabang',
              `${pctOf(data.summary.reduce((n, s) => n + s.onTime, 0), data.summary.reduce((n, s) => n + s.breaks, 0))}% tepat waktu`,
            ],
            ['Total terlambat kembali', `${totals.late} menit`],
            ['Menit dipotong', `${totals.charged} menit`],
            ['Total potongan', rupiah.format(totals.penalty)],
          ].map(([label, value]) => (
            <div key={label} className="card p-3">
              <p className="text-xs text-slate-600">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="segmented" role="group" aria-label="Tampilan">
          <button type="button" aria-pressed={view === 'days'} onClick={() => setView('days')} className="segmented-item">Per hari</button>
          <button type="button" aria-pressed={view === 'crew'} onClick={() => setView('crew')} className="segmented-item">Per kru</button>
        </div>
        {view === 'days' && data && data.summary.length > 0 && (
          <>
            <label className="sr-only" htmlFor="br-crew">Kru</label>
            <select id="br-crew" value={crewFilter} onChange={(e) => setCrewFilter(e.target.value)} className="input w-auto">
              <option value="ALL">Semua kru</option>
              {[...data.summary].sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')).map((s) => (
                <option key={s.employeeId} value={s.employeeId}>{s.fullName}</option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="card overflow-hidden">
        {loading && !data ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat rekap…
          </p>
        ) : !data || (view === 'days' ? rows : data.rows).length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada istirahat tercatat pada periode ini.</p>
        ) : view === 'crew' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Kru</th>
                  <th scope="col" className="px-3 py-3 text-right">Istirahat</th>
                  <th scope="col" className="px-3 py-3 text-right">Tepat waktu</th>
                  <th scope="col" className="px-3 py-3 text-right">Rata-rata</th>
                  <th scope="col" className="px-3 py-3 text-right">Terlambat</th>
                  <th scope="col" className="px-3 py-3 text-right">Ditoleransi</th>
                  <th scope="col" className="px-3 py-3 text-right">Dipotong</th>
                  <th scope="col" className="px-3 py-3 text-right">Potongan</th>
                  <th scope="col" className="px-3 py-3 text-right">Sisa toleransi</th>
                  <th scope="col" className="px-4 py-3 text-right">Mulai otomatis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.summary.map((s) => (
                  <tr key={s.employeeId}>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => { setCrewFilter(s.employeeId); setView('days'); }} className="text-left font-medium text-slate-900 hover:underline">
                        {s.fullName}
                      </button>
                      <p className="text-xs text-slate-500">{s.position}</p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">{s.breaks}</td>
                    <td className={`px-3 py-3 text-right ${pctOf(s.onTime, s.breaks) < ON_TIME_TARGET ? 'font-medium text-rose-700' : 'text-slate-700'}`}>
                      {s.onTime} ({pctOf(s.onTime, s.breaks)}%)
                    </td>
                    <td className={`px-3 py-3 text-right ${s.avgMinutes > data.outlet.breakLimitMins ? 'text-rose-700' : 'text-slate-700'}`}>
                      {s.avgMinutes}/{data.outlet.breakLimitMins} mnt
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">{s.lateMinutes} mnt</td>
                    <td className="px-3 py-3 text-right text-slate-700">{s.tolerated} mnt</td>
                    <td className={`px-3 py-3 text-right ${s.charged ? 'font-medium text-rose-700' : 'text-slate-500'}`}>{s.charged} mnt</td>
                    <td className={`px-3 py-3 text-right ${s.penalty ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{s.penalty ? `−${rupiah.format(s.penalty)}` : '-'}</td>
                    <td className={`px-3 py-3 text-right ${s.toleranceLeft === 0 && data.rules.monthlyTolerance > 0 ? 'font-medium text-rose-700' : 'text-slate-700'}`}>
                      {s.toleranceLeft} dari {data.rules.monthlyTolerance} mnt
                      {s.toleranceLeft === 0 && data.rules.monthlyTolerance > 0 && <span className="block text-xs font-normal">habis, telat berikutnya langsung didenda</span>}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">{s.autoStarted || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Tanggal</th>
                  <th scope="col" className="px-3 py-3">Kru</th>
                  <th scope="col" className="px-3 py-3">Sesi</th>
                  <th scope="col" className="px-3 py-3">Mulai</th>
                  <th scope="col" className="px-3 py-3">Selesai</th>
                  <th scope="col" className="px-3 py-3 text-right">Lama</th>
                  <th scope="col" className="px-3 py-3 text-right">Terlambat</th>
                  <th scope="col" className="px-3 py-3 text-right">Dipotong</th>
                  <th scope="col" className="px-3 py-3">Keterangan</th>
                  {canEdit && <th scope="col" className="px-3 py-3"><span className="sr-only">Aksi</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {rows.map((r) => (
                  <tr key={r.breakId ?? `m-${r.employeeId}-${r.date}`} className="align-top">
                    <td className="px-4 py-3 text-slate-800">{fmtDay(r.date)}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-900">{r.fullName}</p>
                      <p className="text-xs text-slate-500">{r.position}</p>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{r.session ?? '-'}</td>
                    <td className="px-3 py-3 text-slate-800">{r.start}</td>
                    <td className="px-3 py-3">
                      {r.end ? (
                        <span className="text-slate-800">{r.end}</span>
                      ) : (
                        <span className="text-amber-700">belum selesai{r.countedUntil ? ` (dihitung s.d. ${r.countedUntil})` : ''}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">{r.minutes} mnt</td>
                    <td className={`px-3 py-3 text-right ${r.lateMinutes ? 'text-amber-700' : 'text-slate-500'}`}>{r.lateMinutes ? `${r.lateMinutes} mnt` : '-'}</td>
                    <td className={`px-3 py-3 text-right ${r.charged ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
                      {r.charged ? `${r.charged} mnt` : r.tolerated ? 'ditoleransi' : '-'}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {[r.manual && 'isian manual', r.autoStarted && 'mulai otomatis', r.outsideRoster && 'di luar giliran'].filter(Boolean).join(' · ')}
                      {r.edited && (
                        <p className="text-slate-500">
                          diubah {r.edited.by ?? ''}: {r.edited.note}
                        </p>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-3 py-3 text-right">
                        {r.breakId && <button type="button" onClick={() => setEditing(r)} className="btn btn-ghost h-8 w-8 p-0" aria-label={`Ubah istirahat ${r.fullName} ${fmtDay(r.date)}`} title="Ubah">
                          <Pencil className="h-4 w-4" aria-hidden />
                        </button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {data && (data.skips?.length ?? 0) > 0 && (
        <section aria-labelledby="skip-recap" className="card overflow-hidden p-0">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 id="skip-recap" className="font-semibold text-slate-900">Lembur tanpa istirahat</h2>
            <p className="text-xs text-slate-500">
              Dibayar tunai oleh kasir, tidak masuk gaji. Total {rupiah.format(data.skips!.reduce((n, s) => n + s.amount, 0))}, belum dibayar{' '}
              {rupiah.format(data.skips!.filter((s) => !s.paidAt && !s.manual).reduce((n, s) => n + s.amount, 0))}.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Tanggal</th>
                  <th scope="col" className="px-3 py-3">Kru</th>
                  <th scope="col" className="px-3 py-3 text-right">Jam</th>
                  <th scope="col" className="px-3 py-3 text-right">Nominal</th>
                  <th scope="col" className="px-3 py-3">Diperintah</th>
                  <th scope="col" className="px-3 py-3">Dibayar kasir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.skips!.map((s) => (
                  <tr key={`${s.employeeId}-${s.date}`}>
                    <td className="px-4 py-3 text-slate-800">{fmtDay(s.date)}</td>
                    <td className="px-3 py-3 font-medium text-slate-900">{s.fullName}</td>
                    <td className="px-3 py-3 text-right text-slate-700">{s.hours} jam</td>
                    <td className="px-3 py-3 text-right text-slate-800">{rupiah.format(s.amount)}</td>
                    <td className="px-3 py-3 text-slate-700">{s.manual ? 'Isian manual' : s.orderedByName}</td>
                    <td className={`px-3 py-3 ${s.paidAt || s.manual ? 'text-slate-700' : 'font-medium text-amber-700'}`}>
                      {s.manual
                        ? '-'
                        : s.paidAt
                          ? `${new Date(s.paidAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${s.paidByName}`
                          : 'Belum dibayar'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="text-xs text-slate-500">
        Terlambat = lama istirahat dikurangi durasi istirahat cabang. Istirahat yang belum ditekan selesai dihitung sampai kru pulang (atau jam tutup cabang).
        Perubahan masuk ke gaji saat draf gaji dihitung ulang.
      </p>

      {editing && (
        <BreakEditDialog
          outletId={outletId}
          row={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setNotice(editing === 'new' ? 'Istirahat ditambahkan.' : 'Istirahat diperbarui.');
            void load();
          }}
        />
      )}
    </div>
  );
}

function BreakEditDialog({ outletId, row, onClose, onSaved }: { outletId: string; row: RecapRow | null; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(row?.date ?? todayWib());
  const [people, setPeople] = useState<{ attendanceId: string; fullName: string; clockIn: string | null; clockOut: string | null }[]>([]);
  const [attendanceId, setAttendanceId] = useState('');
  const [start, setStart] = useState(row?.start ?? '');
  const [end, setEnd] = useState(row?.end ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (row) return;
    apiFetch<typeof people>(`/break-recap/attendances?outletId=${outletId}&date=${date}`)
      .then((list) => {
        setPeople(list);
        setAttendanceId(list[0]?.attendanceId ?? '');
      })
      .catch((e) => setError((e as Error).message));
  }, [row, outletId, date]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { start, end: end || null, note };
      if (row) await apiFetch(`/break-recap/${row.breakId}`, { method: 'PUT', body: JSON.stringify(body) });
      else await apiFetch('/break-recap', { method: 'POST', body: JSON.stringify({ ...body, attendanceId }) });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={row ? `Ubah istirahat ${row.fullName}` : 'Tambah istirahat'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3 text-sm">
        {row ? (
          <p className="text-slate-600">
            {fmtDay(row.date)} · sesi {row.session ?? '-'}
            {row.autoStarted && ' · dimulai otomatis'}
          </p>
        ) : (
          <>
            <label className="block">
              <span className="text-slate-700">Tanggal</span>
              <input type="date" required value={date} max={todayWib()} onChange={(e) => setDate(e.target.value)} className="input mt-1" />
            </label>
            <label className="block">
              <span className="text-slate-700">Kru (yang absen masuk hari itu)</span>
              <select required value={attendanceId} onChange={(e) => setAttendanceId(e.target.value)} className="input mt-1">
                {people.length === 0 && <option value="">Tidak ada absen pada tanggal ini</option>}
                {people.map((p) => (
                  <option key={p.attendanceId} value={p.attendanceId}>
                    {p.fullName} · masuk {p.clockIn ?? '-'}{p.clockOut ? `, pulang ${p.clockOut}` : ''}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-slate-700">Mulai istirahat</span>
            <input type="time" required value={start} onChange={(e) => setStart(e.target.value)} className="input mt-1" />
          </label>
          <label className="block">
            <span className="text-slate-700">Selesai istirahat</span>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="input mt-1" />
            <span className="text-xs text-slate-500">Kosongkan bila kru belum kembali</span>
          </label>
        </div>
        <label className="block">
          <span className="text-slate-700">Catatan</span>
          <textarea required minLength={3} maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misalnya: kru lupa menekan selesai, kembali 15:05 (dicek CCTV)" className="input mt-1" />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">Batal</button>
          <button type="submit" disabled={busy || (!row && !attendanceId)} className="btn btn-primary px-4">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
          </button>
        </div>
      </form>
    </Dialog>
  );
}
