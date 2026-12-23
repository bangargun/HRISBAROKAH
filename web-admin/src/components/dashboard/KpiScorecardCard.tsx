'use client';

import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { GradeBadge, MONTHS, ScoreText, fmtScore } from '@/components/kpi/shared';
import type { KpiSummaryData } from '@/components/kpi/KpiSummary';

const VIEWERS = ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN', 'AREA_MANAGER'];

/** Kartu Dasbor: KPI 2027 bulan berjalan dan tugas penilaian yang menunggu peran ini. */
export default function KpiScorecardCard({ role, onOpen }: { role?: string; onOpen: (menu: string, subTab?: string) => void }) {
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
  if (!data) return <div className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white" aria-label="Memuat KPI" />;

  const scored = data.outlets.filter((o) => o.score !== null);
  const best = scored[0];
  const worst = scored.length > 1 ? scored[scored.length - 1] : null;
  const admin = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const draftOutlets = data.outlets.filter((o) => o.status === 'DRAFT').length;
  const tasks = [
    admin && data.progress.locked > 0 && { title: `Validasi ${data.progress.locked} scorecard`, note: 'Sudah dikunci atasan, menunggu HR', tab: 'kpi-outlet' },
    data.progress.missing > 0 && { title: `${data.progress.missing} indikator belum terisi`, note: 'Isi capaian manual sebelum akhir bulan', tab: 'kpi-outlet', alert: true },
    role === 'AREA_MANAGER' && draftOutlets > 0 && { title: `${draftOutlets} scorecard cabang belum dikunci`, note: 'Kunci setelah isian lengkap', tab: 'kpi-outlet' },
  ].filter(Boolean) as { title: string; note: string; tab: string; alert?: boolean }[];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <section className="card lg:col-span-2" aria-labelledby="kpi-card-title">
        <div className="flex items-center border-b border-slate-200 px-4 py-3">
          <h2 id="kpi-card-title" className="text-sm font-semibold text-slate-900">KPI {MONTHS[data.month - 1]} {data.year}</h2>
          <button type="button" onClick={() => onOpen('performance', 'kpi-summary')} className="ml-auto flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
            Buka Penilaian Kinerja <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs text-slate-500">Perusahaan</p>
            <p className="mt-1 flex items-baseline gap-2 text-2xl"><ScoreText v={data.corporate.score} /> <GradeBadge grade={data.corporate.grade} /></p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">Kepala Outlet terbaik</p>
            {best ? <><p className="mt-1 truncate text-sm font-semibold text-slate-900">{best.name}</p><p className="text-xs text-slate-500">{fmtScore(best.score)} · {best.grade}</p></>
              : <p className="mt-1 text-sm text-slate-500">Belum ada nilai</p>}
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">Perlu perhatian</p>
            {worst ? <><p className={`mt-1 truncate text-sm font-semibold ${worst.grade === 'D' || worst.grade === 'C' ? 'text-rose-700' : 'text-slate-900'}`}>{worst.name}</p><p className="text-xs text-slate-500">{fmtScore(worst.score)} · {worst.grade}</p></>
              : <p className="mt-1 text-sm text-slate-500">–</p>}
          </div>
        </div>
        {scored.length > 0 && (
          <div className="flex h-28 items-end gap-2 border-t border-slate-100 px-4 pb-3 pt-4">
            {data.outlets.map((o) => (
              <div key={o.scopeId} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={o.name}>
                <span className="text-[12px] tabular-nums text-slate-600">{fmtScore(o.score)}</span>
                <div className={`w-full rounded-t ${o.grade === 'D' ? 'bg-rose-400' : o.grade === 'C' ? 'bg-amber-400' : 'bg-brand-400'}`} style={{ height: `${Math.max(3, (o.score ?? 0) * 0.6)}px` }} />
                <span className="w-full truncate text-center text-[11px] text-slate-500">{o.name}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="card" aria-labelledby="kpi-task-title">
        <h2 id="kpi-task-title" className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Tugas KPI saya</h2>
        {tasks.length === 0 ? <p className="px-4 py-6 text-sm text-slate-500">Tidak ada yang menunggu.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {tasks.map((t) => (
              <li key={t.title}>
                <button type="button" onClick={() => onOpen('performance', t.tab)} className="w-full px-4 py-3 text-left hover:bg-slate-50">
                  <p className="font-medium text-slate-900">{t.title}</p>
                  <p className={`text-xs ${t.alert ? 'text-rose-700' : 'text-slate-500'}`}>{t.note}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
