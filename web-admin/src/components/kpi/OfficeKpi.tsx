'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { todayYmd } from '@/lib/ymd';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import PeriodPicker, { monthName } from '@/components/PeriodPicker';
import { CELL, GradeBadge, HEAD_ROW, INCOMPLETE, MIN_FILLED, SCALE_NOTE, fmtScore, type Grade } from './shared';

export type OfficeKpiKey = 'visits' | 'reports' | 'opname' | 'attendance' | 'clock' | 'kasbon' | 'quran' | 'prayer';
export const OFFICE_LABEL: Record<OfficeKpiKey, string> = {
  visits: 'Kunjungan resto', reports: 'Laporan harian', opname: 'Stok opname', attendance: 'Kehadiran',
  clock: 'Tertib absen HRIS', kasbon: 'Tanpa kasbon', quran: "Al-Qur'an", prayer: 'Shalat',
};

type State = 'ok' | 'short' | 'late' | 'none' | 'pending' | 'off';
interface Day { date: string; visit: { state: State; minutes: number | null }; report: { state: State; at: string | null; deadline: string }; opname: { state: State } }
interface Row {
  employee: { id: string; fullName: string; position: string };
  period: { start: string; end: string };
  score: number; grade: Grade | null; filled: number;
  parts: { key: OfficeKpiKey; weight: number; value: number | null; detail: string }[];
  outlets: { id: string; name: string; inMris: boolean; days: Day[] }[];
  manualVisits: { id: string; outletId: string; date: string; startAt: string; endAt: string; enteredByName: string; note: string | null }[];
}
interface Data { year: number; month: number; running: { year: number; month: number }; cutoff: number; startDate: string; minVisitMins: number; mrisError: string | null; rows: Row[] }

const pad = (n: number) => String(n).padStart(2, '0');
const toMonth = (x: { year: number; month: number }) => `${x.year}-${pad(x.month)}`;
const dateFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('id-ID', { ...opts, timeZone: 'UTC' });
const [DAY, SHORT, FULL] = [dateFmt({ weekday: 'short' }), dateFmt({ day: 'numeric', month: 'short' }), dateFmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })];
const asDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const received = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
const duration = (m: number) => (m < 60 ? `${m} m` : `${Math.floor(m / 60)} j${m % 60 ? ` ${m % 60} m` : ''}`);
const tone = (v: number) => (v < 60 ? 'font-semibold text-rose-700' : 'text-slate-900');
const names = (r: Row) => r.outlets.map((o) => o.name).join(', ');

const CHIP: Partial<Record<State, string>> = { ok: 'bg-emerald-100 text-emerald-900', short: 'bg-yellow-300 text-ink', late: 'bg-yellow-300 text-ink', none: 'bg-rose-700 text-white' };
function Chip({ state, children }: { state: State; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded px-1.5 py-1 text-xs font-semibold ${CHIP[state] ?? 'font-normal text-slate-600'}`}>{children}</span>;
}

const KINDS: { label: string; cell: (d: Day) => [State, string] }[] = [
  { label: 'Kunjungan', cell: ({ visit: v }) => [v.state, v.state === 'off' ? 'Libur' : v.state === 'none' ? 'Tidak' : v.minutes ? duration(v.minutes) : v.state === 'pending' ? 'Belum' : '–'] },
  { label: 'Laporan harian', cell: ({ report: r }) => [r.state, r.state === 'off' ? '–' : r.state === 'none' ? 'Tidak ada' : r.state === 'pending' ? 'Ditunggu' : r.at ? received.format(new Date(r.at)) : 'Ada'] },
  { label: 'Stok opname', cell: ({ opname: o }) => [o.state, o.state === 'off' ? '–' : o.state === 'ok' ? 'Ada' : o.state === 'pending' ? 'Ditunggu' : 'Belum'] },
];

/** Tab KPI Kantor: nilai admin yang mengawasi resto, lalu rincian per hari untuk satu orang. */
export default function OfficeKpi({ canEdit, showToast }: { canEdit: boolean; showToast: (m: string) => void }) {
  const [month, setMonth] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<Data>(`/office-kpi${month ? `?year=${month.slice(0, 4)}&month=${Number(month.slice(5))}` : ''}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [month]);
  useEffect(() => { setData(null); load(); }, [load]);

  const shown = data ? toMonth(data) : month ?? todayYmd().slice(0, 7);
  const bar = <PeriodPicker value={shown} running={data && toMonth(data.running)} cutoff={data?.cutoff ?? null} onChange={setMonth} />;
  const row = data?.rows.find((r) => r.employee.id === picked);
  if (row && data) return <Detail key={`${row.employee.id}${shown}`} bar={bar} row={row} data={data} canEdit={canEdit} onBack={() => setPicked(null)} onChanged={(m) => { showToast(m); load(); }} />;

  const rows = [...(data?.rows ?? [])].sort((a, b) => Number(!!b.grade) - Number(!!a.grade) || b.score - a.score);
  const graded = rows.filter((r) => r.filled > 0);
  const today = todayYmd();
  const todo = rows.flatMap((r) => r.outlets.flatMap((o) => o.days.flatMap((d) => [
    ...(d.date === today && d.visit.state === 'pending' ? [{ kind: 'visit', who: r.employee.fullName, what: `Belum genap berkunjung ke ${o.name}`, note: d.visit.minutes ? `Baru ${duration(d.visit.minutes)}` : `Minimal ${data!.minVisitMins} menit` }] : []),
    ...(d.date < today && d.report.state === 'pending' ? [{ kind: 'report', who: r.employee.fullName, what: `Laporan harian ${o.name}, ${SHORT.format(asDate(d.date))}`, note: d.report.deadline === today ? 'Batasnya malam ini pukul 23.59' : `Batasnya ${SHORT.format(asDate(d.report.deadline))} pukul 23.59` }] : []),
  ])));

  return (
    <ModulePage
      bar={bar}
      title={`Admin Kantor, ${monthName(shown)}`}
      figures={[
        ['Rata-rata nilai', graded.length ? fmtScore(graded.reduce((n, r) => n + r.score, 0) / graded.length) : '–'],
        // Hanya berarti untuk periode yang sedang berjalan
        ...(data && toMonth(data.running) !== shown ? [] : [
          ['Kunjungan kurang hari ini', data ? todo.filter((t) => t.kind === 'visit').length : '–'],
          ['Laporan ditunggu', data && !data.mrisError ? todo.filter((t) => t.kind === 'report').length : '–'],
        ] as [string, React.ReactNode][]),
      ]}
    >
      {error ? (
        <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat KPI Kantor: {error}</p>
      ) : !data ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung nilai…</p>
      ) : rows.length === 0 ? (
        <p className="p-10 text-center text-slate-600">Belum ada admin yang dinilai. {canEdit ? 'Pilih admin dan restonya di Atur KPI Kantor.' : 'HR memilih admin dan restonya di Atur KPI Kantor.'}</p>
      ) : (
        <>
          {data.mrisError && <p role="status" className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">Laporan harian dan stok opname belum terbaca, jadi tidak dihitung dulu. {data.mrisError}</p>}
          {shown >= toMonth(data.running) && today < data.startDate && <p role="status" className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">Penilaian mulai {FULL.format(asDate(data.startDate))}.</p>}
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Admin dan resto yang diawasi</th>
                {rows[0].parts.map((p) => <th key={p.key} scope="col" className={`${CELL} text-right font-medium`}>{OFFICE_LABEL[p.key]}<span className="block font-normal">{p.weight}%</span></th>)}
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Nilai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr key={r.employee.id} className="hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <button type="button" onClick={() => setPicked(r.employee.id)} className="min-h-11 text-left">
                      <span className="block font-semibold text-slate-900 underline-offset-2 hover:underline">{r.employee.fullName}</span>
                      <span className="block text-xs text-slate-600">{names(r) || 'Tidak mengawasi resto di periode ini'}</span>
                    </button>
                  </td>
                  {r.parts.map((p) => <td key={p.key} className={`${CELL} text-right`}>{p.value === null ? <span className="text-xs text-slate-600">belum ada</span> : <span className={tone(p.value)}>{Math.round(p.value)}</span>}</td>)}
                  <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right sm:pr-8"><Score row={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {toMonth(data.running) === shown && (
            <section className="border-t border-slate-200 px-4 py-6 sm:px-8">
              <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Yang perlu dikerjakan hari ini</h3>
              {todo.length === 0 ? <p className="py-3 text-slate-700">Tidak ada yang tertunda.</p> : (
                <ul className="divide-y divide-slate-200">
                  {todo.map((t) => (
                    <li key={`${t.who}${t.what}`} className="grid gap-x-6 py-2.5 sm:grid-cols-[14rem_minmax(0,1fr)_minmax(0,1fr)]">
                      <span className="font-semibold text-slate-900">{t.who}</span><span>{t.what}</span><span className="text-slate-700">{t.note}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <p className="border-t border-slate-200 px-4 py-4 text-xs leading-relaxed text-slate-600 sm:px-8">
            Klik nama untuk melihat rincian per hari. Bagian yang belum ada datanya tidak dihitung dan bobotnya dibagi ke bagian lain; nilai huruf keluar bila bobot terisi minimal {MIN_FILLED}%. {SCALE_NOTE}
          </p>
        </>
      )}
    </ModulePage>
  );
}

function Score({ row }: { row: Row }) {
  if (!row.grade) return row.filled ? <><span className="mr-2 text-base font-bold text-slate-500">{fmtScore(row.score)}</span>{INCOMPLETE}</> : <span className="text-xs text-slate-600">Belum dimulai</span>;
  return <><span className="mr-2 text-base font-bold text-slate-900">{fmtScore(row.score)}</span><GradeBadge grade={row.grade} /></>;
}

function Detail({ bar, row, data, canEdit, onBack, onChanged }: { bar: React.ReactNode; row: Row; data: Data; canEdit: boolean; onBack: () => void; onChanged: (m: string) => void }) {
  const dates = Array.from(new Set(row.outlets.flatMap((o) => o.days.map((d) => d.date)))).sort();
  const pages = Math.max(1, Math.ceil(dates.length / 7));
  const [back, setBack] = useState(0); // 0 = tujuh hari terakhir
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = dates.length - back * 7;
  const week = dates.slice(Math.max(0, end - 7), end);

  async function remove(id: string) {
    if (!window.confirm('Hapus catatan kunjungan ini?')) return;
    try {
      await apiFetch(`/office-kpi/visits/${id}`, { method: 'DELETE' });
      onChanged('Catatan kunjungan dihapus');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <ModulePage
      bar={<><button type="button" onClick={onBack} className="btn btn-dark"><ArrowLeft className="h-4 w-4" aria-hidden /> Semua admin</button>{bar}</>}
      title={row.employee.fullName}
      subtitle={names(row)}
      figures={[[`Nilai ${monthName(toMonth(data))}`, row.filled ? `${fmtScore(row.score)}${row.grade ? ` (${row.grade})` : ''}` : '–']]}
      actions={canEdit && dates.length > 0 && <button type="button" onClick={() => setAdding(true)} className="btn btn-secondary"><Plus className="h-4 w-4" aria-hidden /> Catat kunjungan</button>}
    >
      <div className="space-y-8 px-4 py-6 sm:px-8">
        {error && <p role="alert" className="alert-error">{error}</p>}
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Per hari dan per resto</h3>
              <p className="text-slate-700">Hijau selesai tepat waktu, kuning terlambat atau kurang dari {data.minVisitMins} menit, merah tidak dikerjakan.</p>
            </div>
            {pages > 1 && (
              <div className="flex gap-1">
                <button type="button" aria-label="Tujuh hari sebelumnya" disabled={back >= pages - 1} onClick={() => setBack(back + 1)} className="btn btn-secondary px-2.5"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
                <button type="button" aria-label="Tujuh hari berikutnya" disabled={back === 0} onClick={() => setBack(back - 1)} className="btn btn-secondary px-2.5"><ChevronRight className="h-4 w-4" aria-hidden /></button>
              </div>
            )}
          </div>
          {week.length === 0 ? <p className="py-4 text-slate-700">Belum ada hari yang dinilai di periode ini.</p> : (
            <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Rincian per hari">
              <table className="w-full text-left">
                <thead>
                  <tr className={HEAD_ROW}>
                    <th scope="col" className="py-2 pr-3 font-medium"><span className="sr-only">Pekerjaan</span></th>
                    {week.map((d) => <th key={d} scope="col" className="whitespace-nowrap px-2 py-2 text-center font-medium">{Number(d.slice(8))} {DAY.format(asDate(d))}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {KINDS.flatMap((k) => row.outlets.map((o) => (
                    <tr key={`${k.label}${o.id}`}>
                      <th scope="row" className="min-w-40 py-2 pr-3 font-normal"><span className="font-semibold text-slate-900">{k.label}</span> {o.name}</th>
                      {week.map((d) => {
                        const day = o.days.find((x) => x.date === d);
                        const [state, text] = day ? k.cell(day) : (['off', '–'] as [State, string]);
                        return <td key={d} className="px-2 py-2 text-center"><Chip state={state}>{text}</Chip></td>;
                      })}
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Dari mana nilainya</h3>
          <dl className="divide-y divide-slate-200">
            {row.parts.map((p) => (
              <div key={p.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)_4rem_4rem]">
                <dt className="font-semibold text-slate-900">{OFFICE_LABEL[p.key]}</dt>
                <dd className="col-start-1 text-slate-700 sm:col-start-2">{p.detail}</dd>
                <dd className="col-start-1 text-xs text-slate-600 sm:col-start-3 sm:text-right sm:text-sm">{p.weight}%</dd>
                <dd className="col-start-2 row-start-1 text-right font-semibold tabular-nums sm:col-start-4">{p.value === null ? '–' : <span className={tone(p.value)}>{fmtScore(p.value)}</span>}</dd>
              </div>
            ))}
          </dl>
        </section>

        {row.manualVisits.length > 0 && (
          <section>
            <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Kunjungan yang dicatat HR</h3>
            <ul className="divide-y divide-slate-200">
              {row.manualVisits.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span>
                    <span className="block font-semibold text-slate-900">{SHORT.format(asDate(v.date))}, {row.outlets.find((o) => o.id === v.outletId)?.name}, {clock.format(new Date(v.startAt))} sampai {clock.format(new Date(v.endAt))}</span>
                    <span className="text-slate-700">{v.note} (dicatat {v.enteredByName})</span>
                  </span>
                  {canEdit && <button type="button" onClick={() => remove(v.id)} className="btn btn-secondary text-rose-700">Hapus</button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {adding && <VisitDialog row={row} dates={dates} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged('Kunjungan tercatat'); }} />}
    </ModulePage>
  );
}

/** HR mencatat kunjungan yang lupa diabsen. */
function VisitDialog({ row, dates, onClose, onSaved }: { row: Row; dates: string[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ outletId: row.outlets[0].id, date: dates[dates.length - 1], start: '', end: '', note: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/office-kpi/visits', { method: 'POST', body: JSON.stringify({ employeeId: row.employee.id, ...form }) });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Catat kunjungan ${row.employee.fullName}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {error && <p role="alert" className="alert-error">{error}</p>}
        <label className="block"><span className="mb-1 block font-medium">Resto</span>
          <select value={form.outletId} onChange={set('outletId')} className="input w-full">{row.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block"><span className="mb-1 block font-medium">Tanggal</span><input type="date" required min={dates[0]} max={dates[dates.length - 1]} value={form.date} onChange={set('date')} className="input w-full" /></label>
          <label className="block"><span className="mb-1 block font-medium">Jam masuk</span><input type="time" required value={form.start} onChange={set('start')} className="input w-full" /></label>
          <label className="block"><span className="mb-1 block font-medium">Jam pulang</span><input type="time" required value={form.end} onChange={set('end')} className="input w-full" /></label>
        </div>
        <label className="block"><span className="mb-1 block font-medium">Alasan</span><input required minLength={5} maxLength={200} value={form.note} onChange={set('note')} className="input w-full" /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Batal</button>
          <button type="submit" disabled={busy} className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan</button>
        </div>
      </form>
    </Dialog>
  );
}
