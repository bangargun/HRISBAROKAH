'use client';

import { todayYmd } from '@/lib/ymd';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, Pencil, Plus } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { periodRange, runningMonth, shiftMonth, type PayFilterProps } from '@/lib/payFilter';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import { saveBlob } from '@/components/PayrollRowDialogs';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';

interface OutletOption {
  id: string;
  name: string;
  payrollCutoffDay: number;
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
const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = (ymd: string) => dayFmt.format(new Date(`${ymd}T00:00:00Z`));
const todayWib = todayYmd;

/** Istirahat satu karyawan per tanggal selama satu periode gaji, lalu hitungan telat dan denda semua karyawan. */
export default function BreakRecapModule({ filter, onFilter, employeeId, onEmployee }: PayFilterProps & { /** Kosong = karyawan pertama */ employeeId: string; onEmployee: (id: string) => void }) {
  const canEdit = EDITORS.includes(getSessionUser()?.role ?? '');
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [data, setData] = useState<Recap | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdf, setPdf] = useState<'one' | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<RecapRow | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets')
      .then(setOutlets)
      .catch((e) => setError((e as Error).message));
  }, []);

  // Selalu satu outlet, sama dengan tab Kehadiran
  const outlet = outlets.find((o) => o.id === filter.outletId) ?? outlets[0];
  const outletId = outlet?.id ?? '';
  const cutoff = outlet?.payrollCutoffDay ?? 31;
  const running = runningMonth(todayYmd(), cutoff);
  const month = filter.month ?? running;
  const months = Array.from({ length: 14 }, (_, i) => shiftMonth(running, -i));
  if (!months.includes(month)) months.push(month);
  const query = `outletId=${outletId}&year=${Number(month.slice(0, 4))}&month=${Number(month.slice(5))}`;
  const latest = useRef(query);
  latest.current = query;

  const load = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    setError(null);
    try {
      const recap = await apiFetch<Recap>(`/break-recap?${query}`);
      if (latest.current === query) setData(recap);
    } catch (e) {
      if (latest.current === query) setError((e as Error).message);
    } finally {
      if (latest.current === query) setLoading(false);
    }
  }, [outletId, query]);
  useEffect(() => {
    setData(null);
    setNotice(null);
    void load();
  }, [load]);

  const people = useMemo(() => [...(data?.summary ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')), [data]);
  const index = Math.max(0, people.findIndex((p) => p.employeeId === employeeId));
  const person = people[index] as RecapSummary | undefined;
  const mine = data?.rows.filter((r) => r.employeeId === person?.employeeId) ?? [];
  const dates: string[] = [];
  if (data) {
    const last = data.period.end < todayYmd() ? data.period.end : todayYmd();
    for (let t = Date.parse(data.period.start); t <= Date.parse(last); t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
  }
  const minutesOf = (id: string) => (data?.rows ?? []).reduce((n, r) => n + (r.employeeId === id ? r.minutes : 0), 0);
  const sum = (key: 'breaks' | 'onTime' | 'lateMinutes' | 'tolerated' | 'charged' | 'penalty') => people.reduce((n, p) => n + p[key], 0);
  const fineOf = (r: RecapRow) => Math.round(r.charged * (data?.rules.penaltyPerMinute ?? 0));
  const rangeText = (m: string) => {
    const { start, end } = periodRange(m, cutoff);
    return `${longDate.format(new Date(start))} sampai ${longDate.format(new Date(end))}`;
  };

  async function download(who?: RecapSummary) {
    setPdf(who ? 'one' : 'all');
    setError(null);
    try {
      saveBlob(await apiBlob(`/break-recap/recap.pdf?${query}${who ? `&employeeId=${who.employeeId}` : ''}`), `Istirahat ${who?.fullName ?? outlet?.name ?? ''} ${month}.pdf`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPdf(null);
    }
  }
  const icon = (kind: 'one' | 'all') => (pdf === kind ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />);

  const bar = (
    <>
      <div className="flex w-full gap-1 sm:w-auto">
        <button type="button" onClick={() => onFilter({ month: shiftMonth(month, -1) })} className="btn btn-secondary px-2.5" aria-label="Periode sebelumnya">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <select aria-label="Rentang tanggal" value={month} onChange={(e) => onFilter({ month: e.target.value })} disabled={!outlet} className="input flex-1 font-medium sm:w-[22rem]">
          {months.map((m) => (
            <option key={m} value={m}>{rangeText(m)}</option>
          ))}
        </select>
        <button type="button" onClick={() => onFilter({ month: shiftMonth(month, 1) })} disabled={month >= running} className="btn btn-secondary px-2.5" aria-label="Periode berikutnya">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {outlets.length > 1 && (
        <select aria-label="Outlet" value={outletId} onChange={(e) => onFilter({ outletId: e.target.value })} className="input font-medium sm:w-auto sm:min-w-[20rem]">
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <button type="button" onClick={() => download()} disabled={!person || !!pdf} className="btn btn-secondary">
          {icon('all')} PDF semua karyawan
        </button>
        {canEdit && (
          <button type="button" onClick={() => setEditing('new')} disabled={!outletId} className="btn btn-primary">
            <Plus className="h-4 w-4" aria-hidden /> Tambah istirahat
          </button>
        )}
      </div>
    </>
  );

  return (
    <ModulePage
      bar={bar}
      tint={outlet && outletTint(outlet.name)}
      title={outlet?.name ?? 'Istirahat'}
      subtitle={data && `Batas istirahat ${data.outlet.breakLimitMins} menit. Toleransi ${data.rules.dailyTolerance} menit per hari, ${data.rules.monthlyTolerance} menit per periode.`}
      total={['Denda istirahat', data ? rupiah.format(sum('penalty')) : '…']}
      figures={[
        ['Istirahat tercatat', data ? sum('breaks') : '…'],
        ['Tepat waktu', data ? `${pctOf(sum('onTime'), sum('breaks'))}%` : '…'],
        ['Telat kembali', data ? `${sum('lateMinutes')} mnt` : '…'],
        ['Kena denda', data ? `${sum('charged')} mnt` : '…'],
      ]}
    >
      {notice && <p role="status" className="px-4 pt-4 font-medium text-emerald-800 sm:px-8">{notice}</p>}
      {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
      {!data ? (
        loading && (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat istirahat…
          </p>
        )
      ) : !person ? (
        <p className="p-10 text-center text-slate-600">Belum ada istirahat tercatat pada periode ini.</p>
      ) : (
        <>
          <section ref={top} aria-labelledby="istirahat-karyawan" className="px-4 pt-6 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 id="istirahat-karyawan" className="text-lg font-bold text-slate-900">Istirahat {person.fullName}</h3>
                <p className="text-slate-600">{person.position}</p>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <div className="flex w-full gap-1 sm:w-auto">
                  <button type="button" onClick={() => onEmployee(people[index - 1].employeeId)} disabled={index === 0} className="btn btn-secondary px-2.5" aria-label="Karyawan sebelumnya">
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                  </button>
                  <select aria-label="Karyawan" value={person.employeeId} onChange={(e) => onEmployee(e.target.value)} className="input flex-1 font-medium sm:w-72">
                    {people.map((p) => (
                      <option key={p.employeeId} value={p.employeeId}>{p.fullName}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => onEmployee(people[index + 1].employeeId)} disabled={index === people.length - 1} className="btn btn-secondary px-2.5" aria-label="Karyawan berikutnya">
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <button type="button" onClick={() => download(person)} disabled={!!pdf} className="btn btn-secondary">
                  {icon('one')} PDF karyawan ini
                </button>
              </div>
            </div>
            <div className="card mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="table-head">
                    <th scope="col" className="px-4 py-3">Tanggal</th>
                    <th scope="col" className="px-3 py-3">Mulai</th>
                    <th scope="col" className="px-3 py-3">Selesai</th>
                    <th scope="col" className="px-3 py-3 text-right">Durasi</th>
                    <th scope="col" className="px-3 py-3 text-right">Telat kembali</th>
                    <th scope="col" className="px-3 py-3 text-right">Denda</th>
                    <th scope="col" className="px-3 py-3">Keterangan</th>
                    {canEdit && <th scope="col" className="px-3 py-3"><span className="sr-only">Aksi</span></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {dates.map((date) => {
                    const list = mine.filter((r) => r.date === date).sort((a, b) => a.start.localeCompare(b.start));
                    if (!list.length) {
                      return (
                        <tr key={date} className="text-slate-600">
                          <th scope="row" className="px-4 py-2 font-normal">{fmtDay(date)}</th>
                          <td colSpan={canEdit ? 7 : 6} className="px-3 py-2">Tidak ada istirahat</td>
                        </tr>
                      );
                    }
                    return list.map((r, i) => (
                      <tr key={r.breakId ?? `m-${date}`} className="text-slate-900">
                        <th scope="row" className="px-4 py-2 font-medium">{i === 0 ? fmtDay(date) : <span className="sr-only">{fmtDay(date)}</span>}</th>
                        <td className="px-3 py-2">{r.start}</td>
                        <td className="px-3 py-2">{r.end ?? <span className="text-amber-800">belum selesai{r.countedUntil ? `, dihitung sampai ${r.countedUntil}` : ''}</span>}</td>
                        <td className="px-3 py-2 text-right">{r.minutes} mnt</td>
                        <td className={`px-3 py-2 text-right ${r.lateMinutes ? 'font-medium text-amber-800' : ''}`}>{r.lateMinutes ? `${r.lateMinutes} mnt` : '-'}</td>
                        <td className={`px-3 py-2 text-right ${r.charged ? 'font-semibold text-rose-700' : ''}`}>{r.charged ? rupiah.format(fineOf(r)) : r.tolerated ? 'ditoleransi' : '-'}</td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {[r.manual && 'isian manual', r.autoStarted && 'mulai otomatis', r.outsideRoster && 'di luar giliran', r.edited && `diubah ${r.edited.by ?? ''}: ${r.edited.note ?? ''}`].filter(Boolean).join(', ')}
                        </td>
                        {canEdit && (
                          <td className="px-3 py-1 text-right">
                            {r.breakId && (
                              <button type="button" onClick={() => setEditing(r)} className="btn btn-ghost h-8 w-8 p-0" aria-label={`Ubah istirahat ${r.fullName} ${fmtDay(r.date)}`} title="Ubah">
                                <Pencil className="h-4 w-4" aria-hidden />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="hitungan-istirahat" className="px-4 pt-8 sm:px-8">
            <h3 id="hitungan-istirahat" className="text-lg font-bold text-slate-900">Hitungan telat dan denda</h3>
            <p className="text-slate-600">
              Telat kembali yang melewati toleransi didenda {rupiah.format(data.rules.penaltyPerMinute)} per menit. Klik nama untuk melihat tanggalnya.
            </p>
            <div className="card mt-4 overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left">
                <thead>
                  <tr className="table-head">
                    <th scope="col" className="px-4 py-3">Karyawan</th>
                    <th scope="col" className="px-3 py-3 text-right">Istirahat</th>
                    <th scope="col" className="px-3 py-3 text-right">Total durasi</th>
                    <th scope="col" className="px-3 py-3 text-right">Telat kembali</th>
                    <th scope="col" className="px-3 py-3 text-right">Ditoleransi</th>
                    <th scope="col" className="px-3 py-3 text-right">Sisa toleransi</th>
                    <th scope="col" className="px-3 py-3 text-right">Kena denda</th>
                    <th scope="col" className="px-4 py-3 text-right">Denda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums text-slate-900">
                  {people.map((p) => (
                    <tr key={p.employeeId} className={p === person ? 'bg-slate-100' : 'hover:bg-slate-50'}>
                      <th scope="row" className="px-4 py-2 font-normal">
                        <button type="button" aria-current={p === person || undefined} onClick={() => { onEmployee(p.employeeId); top.current?.scrollIntoView({ block: 'start' }); }} className="text-left font-semibold underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900">
                          {p.fullName}
                        </button>
                        <span className="block text-xs text-slate-600">{p.position}</span>
                      </th>
                      <td className="px-3 py-2 text-right">{p.breaks} kali</td>
                      <td className="px-3 py-2 text-right">{minutesOf(p.employeeId)} mnt</td>
                      <td className="px-3 py-2 text-right">{p.lateMinutes ? `${p.lateMinutes} mnt` : '-'}</td>
                      <td className="px-3 py-2 text-right">{p.tolerated ? `${p.tolerated} mnt` : '-'}</td>
                      <td className="px-3 py-2 text-right">{p.toleranceLeft} mnt</td>
                      <td className={`px-3 py-2 text-right ${p.charged ? 'font-medium text-rose-700' : ''}`}>{p.charged ? `${p.charged} mnt` : '-'}</td>
                      <td className={`px-4 py-2 text-right ${p.penalty ? 'font-semibold text-rose-700' : ''}`}>{p.penalty ? rupiah.format(p.penalty) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-ink font-bold tabular-nums text-slate-900">
                  <tr>
                    <th scope="row" className="px-4 py-3">Total</th>
                    <td className="px-3 py-3 text-right">{sum('breaks')} kali</td>
                    <td className="px-3 py-3 text-right">{data.rows.reduce((n, r) => n + r.minutes, 0)} mnt</td>
                    <td className="px-3 py-3 text-right">{sum('lateMinutes')} mnt</td>
                    <td className="px-3 py-3 text-right">{sum('tolerated')} mnt</td>
                    <td />
                    <td className="px-3 py-3 text-right">{sum('charged')} mnt</td>
                    <td className="px-4 py-3 text-right">{rupiah.format(sum('penalty'))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </>
      )}
      {data && (data.skips?.length ?? 0) > 0 && (
        <section aria-labelledby="skip-recap" className="card mx-4 mt-8 overflow-hidden p-0 sm:mx-8">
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

      <p className="px-4 py-6 text-xs text-slate-600 sm:px-8">
        Telat kembali = lama istirahat dikurangi durasi istirahat cabang. Istirahat yang belum ditekan selesai dihitung sampai kru pulang (atau jam tutup cabang).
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
    </ModulePage>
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
