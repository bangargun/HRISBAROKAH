'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { MONTHS, fmtScore } from '@/components/kpi/shared';
import type { KpiSummaryData } from '@/components/kpi/KpiSummary';
import { GRADE_COLOR, LINK, OnOpen, TARGET, num, useMounted } from './shared';

const VIEWERS = ['SUPER_ADMIN', 'OWNER', 'HR_ADMIN', 'FINANCE_ADMIN', 'AREA_MANAGER'];
const HEAD = 'text-sm font-semibold text-slate-900';

/** Penilaian kinerja bulan berjalan: perusahaan, tren setahun, tiap outlet, dan tiap departemen. */
export default function KpiCharts({ role, onOpen }: { role?: string; onOpen: OnOpen }) {
  const [data, setData] = useState<KpiSummaryData | null>(null);
  const [failed, setFailed] = useState(false);
  const allowed = !!role && VIEWERS.includes(role);

  useEffect(() => {
    if (!allowed) return;
    const d = new Date();
    apiFetch<KpiSummaryData>(`/kpi-scorecards/summary?year=${d.getFullYear()}&month=${d.getMonth() + 1}`)
      .then(setData)
      .catch(() => setFailed(true));
  }, [allowed]);

  if (!allowed || failed) return null;
  if (!data) return <div className="h-96 animate-pulse rounded-lg border border-slate-200 bg-white" role="status" aria-label="Memuat penilaian kinerja" />;

  const admin = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const draftOutlets = data.outlets.filter((o) => o.status === 'DRAFT').length;
  const tasks = [
    data.progress.missing > 0 && `${num.format(data.progress.missing)} indikator belum terisi, jadi nilai masih sementara`,
    admin && data.progress.locked > 0 && `${num.format(data.progress.locked)} scorecard menunggu validasi HR`,
    role === 'AREA_MANAGER' && draftOutlets > 0 && `${num.format(draftOutlets)} scorecard cabang belum dikunci`,
  ].filter(Boolean) as string[];

  return (
    <section className="card overflow-hidden" aria-labelledby="dash-kpi-title">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-4 sm:px-5">
        <h2 id="dash-kpi-title" className="text-base font-semibold text-slate-900">Penilaian kinerja {MONTHS[data.month - 1]} {data.year}</h2>
        {onOpen && <button type="button" onClick={() => onOpen('performance', 'kpi-summary')} className={LINK}>Buka Penilaian Kinerja</button>}
      </div>
      {tasks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-5">
          <span>{tasks.join('. ')}.</span>
          {onOpen && <button type="button" onClick={() => onOpen('performance', 'kpi-outlet')} className={LINK}>Isi scorecard</button>}
        </div>
      )}
      <div className="grid border-t border-slate-100 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <div className="border-b border-slate-100 p-4 sm:p-5 lg:border-r">
          <Gauge score={data.corporate.score} grade={data.corporate.grade} previous={data.corporate.previous} />
        </div>
        <div className="border-b border-slate-100 p-4 sm:p-5">
          <YearColumns trend={data.trend} current={data.month} year={data.year} />
        </div>
        <div className="border-b border-slate-100 p-4 sm:p-5 lg:col-span-2">
          <OutletBars outlets={data.outlets} onOpen={onOpen && (() => onOpen('performance', 'kpi-outlet'))} />
        </div>
        <div className="p-4 sm:p-5 lg:col-span-2">
          <h3 className={HEAD}>Departemen</h3>
          <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {data.departments.map((d) => <DepartmentRing key={d.scopeId} name={d.name} score={d.score} grade={d.grade} />)}
          </ul>
        </div>
      </div>
    </section>
  );
}

const color = (grade: string | null) => GRADE_COLOR[grade ?? ''] ?? GRADE_COLOR.none;

function Gauge({ score, grade, previous }: { score: number | null; grade: string | null; previous: number | null }) {
  const grown = useMounted();
  const arc = 'M 16 100 A 84 84 0 0 1 184 100';
  // Titik target di busur: 0 di kiri, 100 di kanan
  const a = Math.PI * (1 - TARGET / 100);
  const at = (r: number) => [100 + r * Math.cos(a), 100 - r * Math.sin(a)];
  const [x1, y1] = at(72);
  const [x2, y2] = at(97);
  const delta = score !== null && previous !== null ? score - previous : null;
  return (
    <>
      <h3 className={HEAD}>Perusahaan</h3>
      <div className="relative mx-auto mt-2 max-w-[15rem]">
        <svg viewBox="0 0 200 108" role="img" aria-label={score === null ? 'Nilai perusahaan belum ada' : `Nilai perusahaan ${fmtScore(score)} dari 100, nilai huruf ${grade}, target ${TARGET}`}>
          <path d={arc} fill="none" stroke={GRADE_COLOR.track} strokeWidth="16" strokeLinecap="round" />
          {score !== null && score > 0 && (
            <path d={arc} fill="none" stroke={color(grade)} strokeWidth="16" strokeLinecap="round" pathLength={100} strokeDasharray="100 200" strokeDashoffset={grown ? 100 - score : 100} className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none" />
          )}
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1f3242" strokeWidth="2.5" />
        </svg>
        <p className="absolute inset-x-0 bottom-0 text-center">
          <span className="block text-4xl font-semibold leading-none text-slate-900">{fmtScore(score)}</span>
          <span className="text-sm text-slate-600">{grade ? `Nilai ${grade}` : 'Belum ada nilai'}</span>
        </p>
      </div>
      <p className="mt-3 text-center text-sm text-slate-600">
        Garis hitam: target {TARGET}.{' '}
        {delta !== null && (delta === 0 ? 'Sama dengan bulan lalu.' : `${delta > 0 ? 'Naik' : 'Turun'} ${fmtScore(Math.abs(delta))} dari bulan lalu.`)}
      </p>
    </>
  );
}

function YearColumns({ trend, current, year }: { trend: KpiSummaryData['trend']; current: number; year: number }) {
  const grown = useMounted();
  return (
    <>
      <h3 className={HEAD}>Nilai perusahaan sepanjang {year}</h3>
      <p className="text-sm text-slate-600">Bulan lalu tampil setelah scorecard-nya final. Garis putus-putus: target {TARGET}.</p>
      <ol className="relative mt-6 flex h-40 items-end gap-1 border-b border-slate-300 sm:gap-2">
        <li aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-400" style={{ bottom: `${TARGET}%` }} />
        {trend.map((t) => (
          <li key={t.month} className="relative flex h-full flex-1 items-end justify-center" aria-label={`${MONTHS[t.month - 1]}: ${t.score === null ? 'belum ada nilai' : `${fmtScore(t.score)}${t.final ? '' : ', sementara'}`}`}>
            {t.score !== null && (
              <>
                <span
                  className={`w-full max-w-8 rounded-t bg-ink-600 transition-[height] duration-700 ease-out motion-reduce:transition-none ${t.month === current ? 'bg-ink-800' : ''}`}
                  style={{ height: grown ? `${Math.max(1, t.score)}%` : '0%' }}
                />
                <span className="absolute bg-white px-0.5 text-xs font-semibold tabular-nums text-slate-900" style={{ bottom: `calc(${t.score}% + 2px)` }}>{fmtScore(t.score)}</span>
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-1 flex gap-1 sm:gap-2" aria-hidden>
        {trend.map((t) => (
          <span key={t.month} className={`flex-1 text-center text-xs ${t.month === current ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
            <span className="sm:hidden">{MONTHS[t.month - 1][0]}</span><span className="hidden sm:inline">{MONTHS[t.month - 1].slice(0, 3)}</span>
          </span>
        ))}
      </div>
    </>
  );
}

function OutletBars({ outlets, onOpen }: { outlets: KpiSummaryData['outlets']; onOpen?: () => void }) {
  const grown = useMounted();
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className={HEAD}>Scorecard outlet</h3>
        <ul className="flex flex-wrap gap-x-4 text-xs text-slate-700" aria-label="Keterangan warna">
          {(['A', 'B', 'C', 'D'] as const).map((g, i) => (
            <li key={g} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: GRADE_COLOR[g] }} aria-hidden />{g} {['90–100', '80–89', '70–79', 'di bawah 70'][i]}
            </li>
          ))}
        </ul>
      </div>
      {outlets.length === 0 ? <p className="mt-3 text-sm text-slate-600">Belum ada resto aktif.</p> : (
        <ol className="mt-3">
          {outlets.map((o) => (
            <li key={o.scopeId}>
              <button type="button" onClick={onOpen} disabled={!onOpen} className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 gap-y-1 rounded py-1.5 text-left text-sm enabled:hover:bg-slate-50 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_4.5rem]">
                <span className="truncate font-medium text-slate-900">{o.name}</span>
                <span className="relative order-last col-span-2 h-3 rounded-r bg-slate-100 sm:order-none sm:col-span-1" aria-hidden>
                  <span className="absolute inset-y-0 left-0 rounded-r transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: grown ? `${o.score ?? 0}%` : '0%', background: color(o.grade) }} />
                  <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${TARGET}%` }} />
                </span>
                <span className="text-right tabular-nums text-slate-900"><span className="font-semibold">{fmtScore(o.score)}</span>{o.grade && <span className="ml-2 text-slate-600">{o.grade}</span>}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function DepartmentRing({ name, score, grade }: { name: string; score: number | null; grade: string | null }) {
  const grown = useMounted();
  return (
    <li className="flex items-center gap-3">
      <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r="27" fill="none" stroke={GRADE_COLOR.track} strokeWidth="7" />
        {score !== null && score > 0 && (
          <circle cx="32" cy="32" r="27" fill="none" stroke={color(grade)} strokeWidth="7" strokeLinecap="round" pathLength={100} strokeDasharray="100 200" strokeDashoffset={grown ? 100 - score : 100} className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none" />
        )}
      </svg>
      <span className="min-w-0 text-sm">
        <span className="block truncate text-slate-700">{name}</span>
        <span className="block text-lg font-semibold leading-tight text-slate-900">{fmtScore(score)}</span>
        <span className="block text-xs text-slate-600">{grade ? `Nilai ${grade}` : 'Belum dinilai'}</span>
      </span>
    </li>
  );
}
