'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ModulePage from '@/components/ModulePage';
import { Grade, GradeBadge, INCOMPLETE, KpiRow, MONTHS, MonthPicker, SCALE_NOTE, ScoreText, SheetStatus, fmtScore, fmtValue, useMonth } from './shared';

export interface SheetBrief { scorecard: string; scopeId: string; name: string; manager: string | null; score: number | null; grade: Grade | null; status: SheetStatus; missing: number; filledWeight: number }
/** Kepala Cabang: nilai huruf kosong berarti data belum cukup untuk diperingkat. */
export interface HeadBrief extends SheetBrief {
  areas: { area: string; weight: number; score: number | null }[];
  omzet: { target: number | null; targetNow: number | null; actual: number | null; note: string | null } | null;
}
export interface KpiSummaryData {
  year: number; month: number;
  corporate: SheetBrief & { previous: number | null };
  departments: SheetBrief[];
  outlets: HeadBrief[];
  outletAverage: number | null;
  trend: { month: number; score: number | null; final: boolean }[];
  red: { scorecard: string; scopeId: string; scopeName: string; name: string; unit: KpiRow['unit']; target: number | null; actual: number | null; score: number }[];
  progress: { final: number; locked: number; total: number; missing: number };
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const STATUS: Record<SheetStatus, [string, string]> = {
  DRAFT: ['Diisi PIC', 'bg-slate-200 text-slate-800'], LOCKED: ['Menunggu HR', 'bg-yellow-300 text-ink'], FINAL: ['Final', 'bg-emerald-100 text-emerald-900'],
};

/** Tab Ringkasan KPI: nilai perusahaan, departemen, peringkat Kepala Cabang, dan indikator paling merah. */
export default function KpiSummary({ onCoaching }: { onCoaching: () => void }) {
  const initial = useMonth();
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [data, setData] = useState<KpiSummaryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setData(null);
    try {
      setData(await apiFetch<KpiSummaryData>(`/kpi-scorecards/summary?year=${year}&month=${month}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [year, month]);
  useEffect(() => { load(); }, [load]);

  const delta = data && data.corporate.score !== null && data.corporate.previous !== null ? data.corporate.score - data.corporate.previous : null;

  const go = (y: number, m: number) => { setYear(y); setMonth(m); };
  const H = 'border-b-2 border-ink px-4 pb-3 pt-6 text-base font-bold text-slate-900 sm:px-8';

  return (
    <ModulePage
      bar={
        <>
          <MonthPicker year={year} month={month} onChange={go} />
          <button type="button" onClick={load} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary hidden shrink-0 px-0 sm:ml-auto sm:inline-flex sm:w-10">
            <RefreshCw className="h-4 w-4" aria-hidden />
          </button>
        </>
      }
      title="Ringkasan KPI"
      subtitle={`Perusahaan, ${MONTHS[month - 1]} ${year}`}
      total={['KPI perusahaan', data ? <>{fmtScore(data.corporate.score)}{data.corporate.grade && <span className="ml-2 rounded bg-white px-2 text-xl text-ink">{data.corporate.grade}</span>}</> : '–']}
      figures={[
        ['Dibanding bulan lalu', delta === null ? 'Belum ada' : `${delta >= 0 ? '+' : '−'}${fmtScore(Math.abs(delta))}`],
        ['Rata-rata Kepala Cabang', data ? fmtScore(data.outletAverage) : '–'],
        ['Scorecard final', data ? `${data.progress.final} dari ${data.progress.total}` : '–'],
        ['Menunggu validasi HR', data?.progress.locked ?? '–'],
        ['Indikator belum terisi', data?.progress.missing ?? '–'],
      ]}
    >
      {error ? (
        <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat ringkasan: {error}</p>
      ) : !data ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung KPI…</p>
      ) : (
        <>
          <section aria-labelledby="kpi-red">
            <h3 id="kpi-red" className={H}>Indikator paling merah bulan ini</h3>
            {data.red.length === 0 ? <p className="px-4 py-5 text-slate-600 sm:px-8">Tidak ada indikator di bawah 90.</p> : (
              <ul className="divide-y divide-slate-200">
                {data.red.map((r, i) => (
                  <li key={i} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50 sm:px-8">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{r.name}</p>
                      <p className="text-xs text-slate-600">{r.scopeName}, capaian {fmtValue(r.actual, r.unit)}{r.target !== null && `, target ${fmtValue(r.target, r.unit)}`}</p>
                    </div>
                    <ScoreText v={r.score} className="text-base" />
                    <button type="button" onClick={onCoaching} aria-label={`Buat pendampingan: ${r.name}, ${r.scopeName}`} className="btn btn-sm btn-secondary shrink-0">Buat pendampingan</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="xl:grid xl:grid-cols-[3fr_2fr]">
            <section aria-labelledby="kpi-outlets">
              <h3 id="kpi-outlets" className={H}>Peringkat Kepala Cabang</h3>
              {data.outlets.length === 0 ? <p className="px-4 py-5 text-slate-600 sm:px-8">Belum ada cabang resto aktif.</p> : (
                <table className="w-full text-left">
                  <thead className="sr-only"><tr><th scope="col">Cabang</th><th scope="col">Status</th><th scope="col">Nilai</th></tr></thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.outlets.map((o, i) => (
                      <tr key={o.scopeId} className="hover:bg-slate-50">
                        <td className="py-3 pl-4 pr-2 sm:pl-8">
                          <span className="flex gap-3">
                            <span className="w-5 shrink-0 text-right tabular-nums text-slate-600">{o.grade ? i + 1 : ''}</span>
                            <span><span className="block font-semibold text-slate-900">{o.manager ?? 'Belum ada kepala cabang'}</span><span className="block text-xs text-slate-600">{o.name}</span></span>
                          </span>
                        </td>
                        <td className="px-2 py-3"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${STATUS[o.status][1]}`}>{STATUS[o.status][0]}</span></td>
                        <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right sm:pr-8">{o.grade ? <><ScoreText v={o.score} className="text-base" /> <GradeBadge grade={o.grade} /></> : INCOMPLETE}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <section aria-labelledby="kpi-departments" className="xl:border-l xl:border-slate-200">
              <h3 id="kpi-departments" className={H}>Departemen</h3>
              <ul className="divide-y divide-slate-200">
                {data.departments.map((d) => (
                  <li key={d.scorecard} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-8">
                    <span className="font-semibold text-slate-900">{d.name}</span>
                    <span className="whitespace-nowrap">{d.score === null ? <span className="text-xs text-slate-600">belum diisi</span> : <><ScoreText v={d.score} className="text-base" /> <GradeBadge grade={d.grade} /></>}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section aria-labelledby="kpi-trend">
            <h3 id="kpi-trend" className={H}>Nilai KPI perusahaan per bulan, {year}</h3>
            <div className="flex h-52 items-end gap-1 px-4 pt-6 sm:gap-3 sm:px-8">
              {data.trend.map((t) => (
                <button key={t.month} type="button" onClick={() => go(year, t.month)} aria-label={`${MONTHS[t.month - 1]}: ${t.score === null ? 'belum ada nilai' : fmtScore(t.score)}`}
                  className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded hover:bg-slate-100">
                  {t.score !== null && <span className="text-xs tabular-nums text-slate-700">{fmtScore(t.score)}</span>}
                  <span className={`w-full ${t.score === null ? 'bg-slate-200' : t.final ? 'bg-blue-800' : 'bg-blue-300'}`} style={{ height: `${t.score === null ? 2 : Math.max(4, t.score * 1.3)}px` }} />
                  <span className={`pb-1 text-xs ${t.month === month ? 'font-bold text-slate-900' : 'text-slate-600'}`}>{SHORT[t.month - 1]}</span>
                </button>
              ))}
            </div>
          </section>
          <p className="mt-4 border-t border-slate-200 px-4 py-4 text-xs text-slate-600 sm:px-8">Batang biru tua sudah final, biru muda masih sementara. {SCALE_NOTE}</p>
        </>
      )}
    </ModulePage>
  );
}
