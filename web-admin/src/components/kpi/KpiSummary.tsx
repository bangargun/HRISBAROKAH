'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Grade, GradeBadge, KpiRow, MonthPicker, SCALE_NOTE, ScoreText, SheetStatus, fmtScore, fmtValue, useMonth } from './shared';

export interface SheetBrief { scorecard: string; scopeId: string; name: string; manager: string | null; score: number | null; grade: Grade | null; status: SheetStatus; missing: number }
export interface KpiSummaryData {
  year: number; month: number;
  corporate: SheetBrief & { previous: number | null };
  departments: SheetBrief[];
  outlets: SheetBrief[];
  outletAverage: number | null;
  trend: { month: number; score: number | null; final: boolean }[];
  red: { scorecard: string; scopeId: string; scopeName: string; name: string; unit: KpiRow['unit']; target: number | null; actual: number | null; score: number }[];
  progress: { final: number; locked: number; total: number; missing: number };
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const STATUS: Record<SheetStatus, [string, string]> = {
  DRAFT: ['Diisi PIC', 'text-slate-500'], LOCKED: ['Menunggu HR', 'text-amber-700'], FINAL: ['Final', 'text-emerald-700'],
};
const gradeCount = (list: SheetBrief[]) =>
  (['A', 'B', 'C', 'D'] as Grade[]).map((g) => `${list.filter((o) => o.grade === g).length} ${g}`).join(' · ');

/** Tab Ringkasan KPI: nilai perusahaan, departemen, peringkat Kepala Outlet, dan indikator paling merah. */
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

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
        <span className="ml-auto text-xs text-slate-500">{SCALE_NOTE}</span>
      </div>
      {error ? (
        <p role="alert" className="card p-10 text-center text-rose-700">Gagal memuat ringkasan: {error}</p>
      ) : !data ? (
        <p className="card flex items-center justify-center gap-2 p-10 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung KPI…</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="KPI Perusahaan">
              <p className="flex items-baseline gap-2 text-3xl"><ScoreText v={data.corporate.score} /> <GradeBadge grade={data.corporate.grade} /></p>
              <p className={`mt-1 text-xs ${delta === null ? 'text-slate-500' : delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {delta === null ? 'Bulan lalu belum final' : `${delta >= 0 ? '▲' : '▼'} ${fmtScore(Math.abs(delta))} dari bulan lalu`}
              </p>
            </Stat>
            <Stat label="Rata-rata Kepala Outlet">
              <p className="flex items-baseline gap-2 text-3xl"><ScoreText v={data.outletAverage} /></p>
              <p className="mt-1 text-xs text-slate-500">{gradeCount(data.outlets)}</p>
            </Stat>
            <Stat label="Scorecard sudah final">
              <p className="text-3xl font-semibold tabular-nums text-slate-900">{data.progress.final} <span className="text-base font-normal text-slate-500">/ {data.progress.total}</span></p>
              <p className={`mt-1 text-xs ${data.progress.locked ? 'text-amber-700' : 'text-slate-500'}`}>{data.progress.locked} menunggu validasi HR</p>
            </Stat>
            <Stat label="Indikator belum terisi">
              <p className={`text-3xl font-semibold tabular-nums ${data.progress.missing ? 'text-rose-700' : 'text-slate-900'}`}>{data.progress.missing}</p>
              <p className="mt-1 text-xs text-slate-500">di scorecard yang belum final</p>
            </Stat>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <section className="card xl:col-span-2">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Nilai KPI perusahaan per bulan, {year}</h2>
              <div className="flex h-48 items-end gap-2 px-4 pb-3 pt-4">
                {data.trend.map((t) => (
                  <div key={t.month} className="flex flex-1 flex-col items-center gap-1">
                    {t.score !== null ? (
                      <>
                        <span className="text-[11px] tabular-nums text-slate-600">{fmtScore(t.score)}</span>
                        <div className={`w-full rounded-t ${t.final ? 'bg-brand-400' : 'bg-brand-200'}`} style={{ height: `${Math.max(4, t.score * 1.3)}px` }} />
                      </>
                    ) : <div className="h-1 w-full rounded bg-slate-100" />}
                    <span className={`text-[11px] ${t.month === month ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{SHORT[t.month - 1]}</span>
                  </div>
                ))}
              </div>
              <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500">Batang penuh = nilai final. Bulan yang dipilih tampil sementara bila belum final.</p>
            </section>
            <section className="card">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Departemen</h2>
              <table className="w-full">
                <tbody className="divide-y divide-slate-100">
                  {data.departments.map((d) => (
                    <tr key={d.scorecard}>
                      <td className="px-4 py-2.5">{d.name}</td>
                      <td className="px-2 py-2.5 text-right">{d.score === null ? <span className="text-xs text-slate-400">belum diisi</span> : <ScoreText v={d.score} />}</td>
                      <td className="w-12 pr-4 text-right"><GradeBadge grade={d.grade} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <section className="card overflow-x-auto">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Peringkat Kepala Outlet</h2>
              {data.outlets.length === 0 ? <p className="p-6 text-center text-slate-500">Belum ada cabang resto aktif.</p> : (
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th scope="col" className="px-4 py-2 font-medium">Cabang</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Nilai</th>
                      <th scope="col" />
                      <th scope="col" className="px-4 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.outlets.map((o, i) => (
                      <tr key={o.scopeId}>
                        <td className="px-4 py-2.5"><span className="mr-2 text-xs text-slate-400">{i + 1}</span>{o.name}
                          {o.manager && <span className="block pl-5 text-xs text-slate-500">{o.manager}</span>}</td>
                        <td className="px-2 py-2.5 text-right"><ScoreText v={o.score} /></td>
                        <td className="w-10"><GradeBadge grade={o.grade} /></td>
                        <td className={`px-4 py-2.5 text-xs ${STATUS[o.status][1]}`}>{STATUS[o.status][0]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <section className="card">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Indikator paling merah bulan ini</h2>
              {data.red.length === 0 ? <p className="p-6 text-center text-slate-500">Tidak ada indikator di bawah 90.</p> : (
                <ul className="divide-y divide-slate-100">
                  {data.red.map((r, i) => (
                    <li key={i} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900">{r.name}</p>
                        <p className="text-xs text-slate-500">{r.scopeName} · capaian {fmtValue(r.actual, r.unit)}{r.target !== null && `, target ${fmtValue(r.target, r.unit)}`}</p>
                      </div>
                      <ScoreText v={r.score} />
                      <button type="button" onClick={onCoaching} className="btn btn-secondary px-2 py-1 text-xs">Buat coaching</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <div className="mt-1">{children}</div>
    </section>
  );
}
